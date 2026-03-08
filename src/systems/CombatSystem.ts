/**
 * THREATIO — Combat Resolution System
 * Handles fleet arrival, 1:1 attrition, three-way mutual destruction.
 */
import { World, System, EntityId } from '@/ecs';
import {
  FleetComponent, OwnershipComponent, GarrisonComponent,
  PlanetComponent, SupplyComponent,
} from '@/components';
import type { PlayerComponent, SiegeComponent } from '@/components';
import {
  getAttackerBonus, ASTEROID_BELT_DEFENSE_BONUS,
  PlanetType, BLITZ_ATTACK_BONUS, EMBER_DEFENSE_BONUS,
  GARRISON_DROP_ON_ELIMINATION, SiegeState, BULWARK_DEFENSE_BONUS,
} from '@/config';
import type { GameEvent, GameEventBus } from '@/systems/GameStateManager';
import type { SectorSystem } from './SectorSystem';
import { SectorBonusType } from './SectorSystem';
import type { SupplyBFSSystem } from './SupplyBFSSystem';

export class CombatSystem implements System {
  private eventBus: GameEventBus | null = null;
  private sectorSystem: SectorSystem | null = null;
  private supplySystem: SupplyBFSSystem | null = null;

  setEventBus(bus: GameEventBus): void {
    this.eventBus = bus;
  }

  setSectorSystem(ss: SectorSystem): void { this.sectorSystem = ss; }
  setSupplySystem(ss: SupplyBFSSystem): void { this.supplySystem = ss; }

  update(world: World, _dt: number): void {
    const fleetIds = world.query('Fleet');
    const arrivedFleets = new Map<number, FleetComponent[]>(); // targetPlanetId -> fleets
    const arrivedFleetEntityIds: EntityId[] = [];

    // Collect arrived fleets grouped by target
    for (const fId of fleetIds) {
      const fleet = world.getComponent<FleetComponent>(fId, 'Fleet')!;
      if (fleet.progress >= 1.0) {
        const target = fleet.targetPlanetId;
        if (!arrivedFleets.has(target)) arrivedFleets.set(target, []);
        arrivedFleets.get(target)!.push(fleet);
        arrivedFleetEntityIds.push(fId);
      }
    }

    // Build player lookup
    const playerMap = new Map<number, PlayerComponent>();
    for (const pId of world.query('Player')) {
      const p = world.getComponent<PlayerComponent>(pId, 'Player')!;
      playerMap.set(p.playerId, p);
    }

    // Resolve combat per target planet
    for (const [targetId, fleets] of arrivedFleets) {
      if (!world.entityExists(targetId)) continue;

      // Check for three-way battle (multiple attackers from different players)
      const uniqueAttackers = new Set(fleets.map(f => f.ownerId));
      const owner = world.getComponent<OwnershipComponent>(targetId, 'Ownership');

      if (uniqueAttackers.size > 1) {
        // Three-way: mutual destruction of all attacking fleets
        this.eventBus?.emit({ type: 'three_way_battle', planetId: targetId });
        continue; // fleets get destroyed below, garrison stays
      }

      // Single attacker
      const fleet = fleets[0];
      const totalAttackArmies = fleets.reduce((sum, f) => sum + f.armies, 0);

      if (!owner) continue;
      const garrison = world.getComponent<GarrisonComponent>(targetId, 'Garrison');
      const planet = world.getComponent<PlanetComponent>(targetId, 'Planet');
      if (!garrison || !planet) continue;

      // Same owner reinforcement
      if (owner.playerId === fleet.ownerId) {
        garrison.armies = Math.min(garrison.cap, garrison.armies + totalAttackArmies);
        garrison.displayArmies = Math.floor(garrison.armies);
        continue;
      }

      // Combat resolution
      const attackerPlayer = playerMap.get(fleet.ownerId);
      const defenderPlayer = owner.playerId !== null ? playerMap.get(owner.playerId) : undefined;

      let attackBonus = getAttackerBonus(fleet.supplyAtLaunch);

      // BLITZ bonus
      if (attackerPlayer?.blitzActive) {
        attackBonus += BLITZ_ATTACK_BONUS;
      }

      let defenseBonus = 0;
      if (planet.planetType === PlanetType.AsteroidBelt) {
        defenseBonus += ASTEROID_BELT_DEFENSE_BONUS;
      }
      // EMBER order
      if (defenderPlayer?.orderActive && defenderPlayer.orderSlot === 'EMBER') {
        defenseBonus += EMBER_DEFENSE_BONUS;
      }
      // Bulwark sector bonus: +15% defense when defender fully controls a Bulwark sector
      if (owner.playerId && this.sectorSystem && planet.sectorId) {
        if (this.sectorSystem.playerHasSectorBonus(planet.sectorId, owner.playerId, SectorBonusType.Bulwark)) {
          defenseBonus += BULWARK_DEFENSE_BONUS;
        }
      }

      const effectiveAttack = totalAttackArmies * (1 + attackBonus);
      const effectiveDefense = garrison.armies * (1 + defenseBonus);

      if (effectiveAttack >= effectiveDefense) {
        // Attacker wins (ties go to attacker)
        const remainingArmies = totalAttackArmies - garrison.armies / (1 + attackBonus);
        garrison.armies = Math.max(1, Math.floor(remainingArmies));
        garrison.displayArmies = Math.floor(garrison.armies);
        const previousOwner = owner.playerId;
        owner.playerId = fleet.ownerId;

        this.eventBus?.emit({
          type: 'planet_captured',
          planetId: targetId,
          newOwner: fleet.ownerId,
          previousOwner,
        });

        // If captured planet was a Capital, handle siege state
        if (planet.planetType === PlanetType.Capital) {
          const siege = world.getComponent<SiegeComponent>(targetId, 'Siege');
          if (siege && siege.state !== SiegeState.NORMAL) {
            // Capital was under siege or in last stand — handled by SiegeSystem
          }
        }
      } else {
        // Defender wins
        const remainingDefense = garrison.armies - totalAttackArmies * (1 + attackBonus) / (1 + defenseBonus);
        garrison.armies = Math.max(1, Math.ceil(remainingDefense));
        garrison.displayArmies = Math.floor(garrison.armies);
      }
    }

    // Destroy all arrived fleet entities
    for (const fId of arrivedFleetEntityIds) {
      world.destroyEntity(fId);
    }

    // Notify supply system of combat for debounce
    if (arrivedFleets.size > 0) {
      this.supplySystem?.notifyCombat();
    }
  }
}
