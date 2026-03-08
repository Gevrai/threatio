/**
 * THREATIO — Game State Manager & Tick Loop
 * Orchestrates the 2Hz authoritative game loop and match phase state machine.
 */
import { World, EntityId } from '@/ecs';
import { MatchPhase, TICK_MS, PlanetType } from '@/config';
import { SupplyBFSSystem } from './SupplyBFSSystem';
import { GenerationSystem } from './GenerationSystem';
import { CombatSystem } from './CombatSystem';
import { FleetMovementSystem } from './FleetMovementSystem';
import { SiegeSystem } from './SiegeSystem';
import { OrderSystem } from './OrderSystem';
import { SectorSystem } from './SectorSystem';
import type { FleetOrder } from './FleetMovementSystem';
import type { OrderActivation } from './OrderSystem';
import type { PlayerComponent } from '@/components';

/** Game events emitted by systems */
export interface GameEvent {
  type: string;
  [key: string]: unknown;
}

/** Simple event bus for game systems */
export class GameEventBus {
  private listeners: Array<(event: GameEvent) => void> = [];
  private eventQueue: GameEvent[] = [];

  on(listener: (event: GameEvent) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  emit(event: GameEvent): void {
    this.eventQueue.push(event);
  }

  flush(): GameEvent[] {
    const events = [...this.eventQueue];
    for (const event of events) {
      for (const listener of this.listeners) {
        listener(event);
      }
    }
    this.eventQueue = [];
    return events;
  }

  clear(): void {
    this.eventQueue = [];
  }
}

export class GameStateManager {
  readonly world: World;
  readonly eventBus: GameEventBus;

  // Systems
  readonly supplySystem: SupplyBFSSystem;
  readonly generationSystem: GenerationSystem;
  readonly combatSystem: CombatSystem;
  readonly fleetSystem: FleetMovementSystem;
  readonly siegeSystem: SiegeSystem;
  readonly orderSystem: OrderSystem;
  readonly sectorSystem: SectorSystem;

  // State
  matchPhase: MatchPhase = MatchPhase.LOBBY;
  tickCount = 0;
  winnerId: number | null = null;
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private tickCallbacks: Array<(tick: number, events: GameEvent[]) => void> = [];

  constructor() {
    this.world = new World();
    this.eventBus = new GameEventBus();

    this.supplySystem = new SupplyBFSSystem();
    this.generationSystem = new GenerationSystem();
    this.combatSystem = new CombatSystem();
    this.fleetSystem = new FleetMovementSystem();
    this.siegeSystem = new SiegeSystem();
    this.orderSystem = new OrderSystem();
    this.sectorSystem = new SectorSystem();

    // Wire event bus
    this.combatSystem.setEventBus(this.eventBus);
    this.siegeSystem.setEventBus(this.eventBus);
    this.orderSystem.setEventBus(this.eventBus);

    // Wire cross-system references
    this.fleetSystem.setOrderSystem(this.orderSystem);
    this.fleetSystem.setSectorSystem(this.sectorSystem);
    this.generationSystem.setSectorSystem(this.sectorSystem);
    this.combatSystem.setSectorSystem(this.sectorSystem);
    this.combatSystem.setSupplySystem(this.supplySystem);
    this.supplySystem.setSectorSystem(this.sectorSystem);
  }

  onTick(callback: (tick: number, events: GameEvent[]) => void): void {
    this.tickCallbacks.push(callback);
  }

  /** Queue a fleet order (from player input or bot) */
  sendFleet(order: FleetOrder): void {
    this.fleetSystem.queueOrder(order);
  }

  /** Queue an order activation */
  activateOrder(activation: OrderActivation): void {
    this.orderSystem.queueActivation(activation);
  }

  startMatch(): void {
    if (this.matchPhase !== MatchPhase.LOBBY) return;
    this.matchPhase = MatchPhase.PLAYING;
    this.tickCount = 0;

    this.tickInterval = setInterval(() => this.tick(), TICK_MS);
  }

  stopMatch(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  /** Run a single game tick — system ordering matters */
  tick(): void {
    if (this.matchPhase !== MatchPhase.PLAYING) return;
    this.tickCount++;

    // 1. Move fleets (includes processing new fleet orders)
    this.fleetSystem.update(this.world, 1);

    // 2. Combat resolution (arrived fleets)
    this.combatSystem.update(this.world, 1);

    // 3. Siege timers
    this.siegeSystem.update(this.world, 1);

    // 4. Supply BFS (after combat, debounced)
    this.supplySystem.update(this.world, 1);

    // 5. Army generation
    this.generationSystem.update(this.world, 1);

    // 6. Order system (BLITZ timers, Command Relay hold)
    this.orderSystem.update(this.world, 1);

    // 7. Sector control
    this.sectorSystem.update(this.world, 1);

    // 8. Update player stats
    this.updatePlayerStats();

    // 9. Check win condition
    this.checkWinCondition();

    // 10. Flush events
    const events = this.eventBus.flush();

    // Notify tick listeners
    for (const cb of this.tickCallbacks) {
      cb(this.tickCount, events);
    }
  }

  private updatePlayerStats(): void {
    const players = this.world.query('Player');
    const planets = this.world.query('Planet', 'Ownership', 'Garrison');

    for (const pId of players) {
      const p = this.world.getComponent<PlayerComponent>(pId, 'Player')!;
      let territory = 0;
      let armies = 0;

      for (const planetId of planets) {
        const owner = this.world.getComponent<import('@/components').OwnershipComponent>(planetId, 'Ownership')!;
        if (owner.playerId === p.playerId) {
          territory++;
          const garrison = this.world.getComponent<import('@/components').GarrisonComponent>(planetId, 'Garrison')!;
          armies += garrison.displayArmies;
        }
      }

      p.territoryCount = territory;
      p.totalArmies = armies;
    }
  }

  private checkWinCondition(): void {
    const players = this.world.query('Player');
    const alive: number[] = [];

    for (const pId of players) {
      const p = this.world.getComponent<PlayerComponent>(pId, 'Player')!;
      if (!p.eliminated) {
        alive.push(p.playerId);
      }
    }

    if (alive.length <= 1 && players.length > 1) {
      this.matchPhase = MatchPhase.ENDED;
      this.winnerId = alive[0] ?? null;
      this.stopMatch();
      this.eventBus.emit({ type: 'match_ended', winnerId: this.winnerId });
      this.eventBus.flush();
    }
  }

  /** Get snapshot of game state for networking */
  getSnapshot(): GameSnapshot {
    const planets: PlanetSnapshot[] = [];
    const fleets: FleetSnapshot[] = [];

    for (const id of this.world.query('Planet', 'Ownership', 'Garrison', 'Supply')) {
      const planet = this.world.getComponent<import('@/components').PlanetComponent>(id, 'Planet')!;
      const owner = this.world.getComponent<import('@/components').OwnershipComponent>(id, 'Ownership')!;
      const garrison = this.world.getComponent<import('@/components').GarrisonComponent>(id, 'Garrison')!;
      const supply = this.world.getComponent<import('@/components').SupplyComponent>(id, 'Supply')!;
      const siege = this.world.getComponent<import('@/components').SiegeComponent>(id, 'Siege');

      planets.push({
        entityId: id,
        ownerId: owner.playerId,
        armies: garrison.displayArmies,
        fractionalArmies: garrison.armies,
        supplyStatus: supply.status,
        siegeState: siege?.state ?? null,
        siegeTicks: siege?.siegeTicks ?? 0,
        lastStandTicks: siege?.lastStandTicks ?? 0,
        siegeAttackerId: siege?.attackerId ?? null,
      });
    }

    for (const id of this.world.query('Fleet')) {
      const fleet = this.world.getComponent<import('@/components').FleetComponent>(id, 'Fleet')!;
      fleets.push({
        entityId: id,
        ownerId: fleet.ownerId,
        armies: fleet.armies,
        sourcePlanetId: fleet.sourcePlanetId,
        targetPlanetId: fleet.targetPlanetId,
        progress: fleet.progress,
      });
    }

    const playerSnapshots: PlayerSnapshot[] = [];
    for (const pId of this.world.query('Player')) {
      const p = this.world.getComponent<PlayerComponent>(pId, 'Player')!;
      playerSnapshots.push({
        playerId: p.playerId,
        name: p.name,
        color: p.color,
        eliminated: p.eliminated,
        blitzUsed: p.blitzUsed,
        blitzActive: p.blitzActive,
        blitzRemainingTicks: p.blitzRemainingTicks,
        orderSlot: p.orderSlot,
        orderActive: p.orderActive,
        orderRemainingTicks: p.orderRemainingTicks,
        territoryCount: p.territoryCount,
        totalArmies: p.totalArmies,
      });
    }

    return {
      tick: this.tickCount,
      phase: this.matchPhase,
      planets,
      fleets,
      players: playerSnapshots,
      winnerId: this.winnerId,
    };
  }
}

// Snapshot types for networking
export interface PlanetSnapshot {
  entityId: number;
  ownerId: number | null;
  armies: number;
  fractionalArmies: number;
  supplyStatus: number;
  siegeState: string | null;
  siegeTicks: number;
  lastStandTicks: number;
  siegeAttackerId: number | null;
}

export interface FleetSnapshot {
  entityId: number;
  ownerId: number;
  armies: number;
  sourcePlanetId: number;
  targetPlanetId: number;
  progress: number;
}

export interface PlayerSnapshot {
  playerId: number;
  name: string;
  color: string;
  eliminated: boolean;
  blitzUsed: boolean;
  blitzActive: boolean;
  blitzRemainingTicks: number;
  orderSlot: string | null;
  orderActive: boolean;
  orderRemainingTicks: number;
  territoryCount: number;
  totalArmies: number;
}

export interface GameSnapshot {
  tick: number;
  phase: MatchPhase;
  planets: PlanetSnapshot[];
  fleets: FleetSnapshot[];
  players: PlayerSnapshot[];
  winnerId: number | null;
}
