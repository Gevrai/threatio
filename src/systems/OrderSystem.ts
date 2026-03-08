/**
 * THREATIO — Order & BLITZ System
 * Handles order activation, BLITZ lockout, Command Relay hold timers.
 */
import { World, System, EntityId } from '@/ecs';
import {
  CommandRelayComponent, OwnershipComponent, GarrisonComponent,
  PlanetComponent,
} from '@/components';
import type { PlayerComponent } from '@/components';
import {
  OrderType, BLITZ_LOCKOUT_TICKS, BLITZ_DURATION_TICKS,
  COMMAND_RELAY_HOLD_TICKS, COMMAND_RELAY_GRACE_TICKS,
  RUPTURE_GARRISON_REDUCTION, OVERDRIVE_DURATION_TICKS,
  EMBER_DURATION_TICKS, WARP_JAM_DURATION_TICKS,
} from '@/config';
import type { GameEventBus } from '@/systems/GameStateManager';

export interface OrderActivation {
  playerId: number;
  orderType: OrderType;
  targetPlanetId?: EntityId; // for RUPTURE and WARP_JAM
}

/** Active WARP_JAM on a specific planet */
export interface WarpJamEntry {
  targetPlanetId: EntityId;
  remainingTicks: number;
}

export class OrderSystem implements System {
  private matchTick = 0;
  private pendingActivations: OrderActivation[] = [];
  private eventBus: GameEventBus | null = null;
  /** Active WARP_JAM effects keyed by target planet */
  readonly activeJams = new Map<EntityId, WarpJamEntry>();

  setEventBus(bus: GameEventBus): void {
    this.eventBus = bus;
  }

  queueActivation(activation: OrderActivation): void {
    this.pendingActivations.push(activation);
  }

  /** Check if a planet is currently jammed */
  isJammed(planetId: EntityId): boolean {
    return this.activeJams.has(planetId);
  }

  update(world: World, _dt: number): void {
    this.matchTick++;

    // Tick down active WARP_JAM effects
    for (const [planetId, jam] of this.activeJams) {
      jam.remainingTicks--;
      if (jam.remainingTicks <= 0) {
        this.activeJams.delete(planetId);
      }
    }

    // Build player lookup
    const playerMap = new Map<number, { entity: EntityId; comp: PlayerComponent }>();
    for (const pId of world.query('Player')) {
      const p = world.getComponent<PlayerComponent>(pId, 'Player')!;
      playerMap.set(p.playerId, { entity: pId, comp: p });
    }

    // Update BLITZ and order timers
    for (const [, pdata] of playerMap) {
      const p = pdata.comp;
      if (p.blitzActive) {
        p.blitzRemainingTicks--;
        if (p.blitzRemainingTicks <= 0) {
          p.blitzActive = false;
          p.blitzRemainingTicks = 0;
        }
      }
      if (p.orderActive) {
        p.orderRemainingTicks--;
        if (p.orderRemainingTicks <= 0) {
          p.orderActive = false;
          p.orderRemainingTicks = 0;
        }
      }
    }

    // Update Command Relay hold timers
    const relays = world.query('Planet', 'CommandRelay', 'Ownership');
    for (const relayId of relays) {
      const relay = world.getComponent<CommandRelayComponent>(relayId, 'CommandRelay')!;
      const owner = world.getComponent<OwnershipComponent>(relayId, 'Ownership')!;

      if (owner.playerId !== null) {
        if (relay.heldByPlayer === owner.playerId) {
          relay.holdTicks++;
          relay.graceTicks = 0;
          relay.gracePlayer = null;

          // Check if order should be granted
          if (relay.holdTicks >= COMMAND_RELAY_HOLD_TICKS) {
            const player = playerMap.get(owner.playerId);
            if (player && player.comp.orderSlot === null) {
              player.comp.orderSlot = relay.assignedOrder;
              this.eventBus?.emit({
                type: 'order_granted',
                playerId: owner.playerId,
                orderType: relay.assignedOrder,
              });
            }
          }
        } else {
          // New holder
          if (relay.heldByPlayer !== null) {
            // Previous holder loses — start grace period
            relay.gracePlayer = relay.heldByPlayer;
            relay.graceTicks = COMMAND_RELAY_GRACE_TICKS;
          }
          relay.heldByPlayer = owner.playerId;
          relay.holdTicks = 0;
        }
      } else {
        // Neutral
        if (relay.heldByPlayer !== null) {
          relay.gracePlayer = relay.heldByPlayer;
          relay.graceTicks = COMMAND_RELAY_GRACE_TICKS;
          relay.heldByPlayer = null;
          relay.holdTicks = 0;
        }
      }

      // Process grace timer
      if (relay.graceTicks > 0) {
        relay.graceTicks--;
        if (relay.graceTicks <= 0 && relay.gracePlayer !== null) {
          const player = playerMap.get(relay.gracePlayer);
          if (player && player.comp.orderSlot === relay.assignedOrder) {
            player.comp.orderSlot = null;
            player.comp.orderActive = false;
            player.comp.orderRemainingTicks = 0;
            this.eventBus?.emit({
              type: 'order_lost',
              playerId: relay.gracePlayer,
              orderType: relay.assignedOrder,
            });
          }
          relay.gracePlayer = null;
        }
      }
    }

    // Process pending activations
    for (const activation of this.pendingActivations) {
      this.processActivation(world, activation, playerMap);
    }
    this.pendingActivations = [];
  }

  private processActivation(
    world: World,
    activation: OrderActivation,
    playerMap: Map<number, { entity: EntityId; comp: PlayerComponent }>
  ): void {
    const player = playerMap.get(activation.playerId);
    if (!player) return;
    const p = player.comp;

    if (activation.orderType === OrderType.BLITZ) {
      if (p.blitzUsed) return;
      if (this.matchTick < BLITZ_LOCKOUT_TICKS) return;

      p.blitzUsed = true;
      p.blitzActive = true;
      p.blitzRemainingTicks = BLITZ_DURATION_TICKS;

      this.eventBus?.emit({ type: 'blitz_activated', playerId: activation.playerId });
      return;
    }

    // Non-BLITZ orders
    if (p.orderSlot !== activation.orderType) return;
    if (p.orderActive) return;

    switch (activation.orderType) {
      case OrderType.RUPTURE: {
        if (!activation.targetPlanetId) return;
        const garrison = world.getComponent<GarrisonComponent>(activation.targetPlanetId, 'Garrison');
        if (garrison) {
          garrison.armies *= (1 - RUPTURE_GARRISON_REDUCTION);
          garrison.displayArmies = Math.floor(garrison.armies);
        }
        p.orderSlot = null; // consumed
        break;
      }
      case OrderType.OVERDRIVE:
        p.orderActive = true;
        p.orderRemainingTicks = OVERDRIVE_DURATION_TICKS;
        break;
      case OrderType.EMBER:
        p.orderActive = true;
        p.orderRemainingTicks = EMBER_DURATION_TICKS;
        break;
      case OrderType.WARP_JAM: {
        if (!activation.targetPlanetId) return;
        this.activeJams.set(activation.targetPlanetId, {
          targetPlanetId: activation.targetPlanetId,
          remainingTicks: WARP_JAM_DURATION_TICKS,
        });
        p.orderSlot = null; // consumed (instant targeted effect)
        break;
      }
    }

    this.eventBus?.emit({
      type: 'order_activated',
      playerId: activation.playerId,
      orderType: activation.orderType,
    });
  }
}
