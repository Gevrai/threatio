/**
 * THREATIO — Capital Siege & Elimination System
 * Manages siege state machine: NORMAL → SIEGED → LAST_STAND → ELIMINATED
 */
import { World, System, EntityId } from '@/ecs';
import {
  PlanetComponent, OwnershipComponent, GarrisonComponent,
  SiegeComponent,
} from '@/components';
import type { PlayerComponent } from '@/components';
import {
  SiegeState, PlanetType, SIEGE_DURATION_TICKS,
  LAST_STAND_DURATION_TICKS, GARRISON_DROP_ON_ELIMINATION,
} from '@/config';
import type { GameEventBus } from '@/systems/GameStateManager';

export class SiegeSystem implements System {
  private eventBus: GameEventBus | null = null;

  setEventBus(bus: GameEventBus): void {
    this.eventBus = bus;
  }

  update(world: World, _dt: number): void {
    const capitalIds = world.query('Planet', 'Ownership', 'Siege');

    // Build player lookup
    const playerMap = new Map<number, { entity: EntityId; comp: PlayerComponent }>();
    for (const pId of world.query('Player')) {
      const p = world.getComponent<PlayerComponent>(pId, 'Player')!;
      playerMap.set(p.playerId, { entity: pId, comp: p });
    }

    for (const entityId of capitalIds) {
      const planet = world.getComponent<PlanetComponent>(entityId, 'Planet')!;
      if (planet.planetType !== PlanetType.Capital) continue;

      const owner = world.getComponent<OwnershipComponent>(entityId, 'Ownership')!;
      const siege = world.getComponent<SiegeComponent>(entityId, 'Siege')!;

      // Find which player this Capital belongs to (original owner)
      let originalOwner: number | null = null;
      for (const [pid, pdata] of playerMap) {
        if (pdata.comp.capitalEntityId === entityId && !pdata.comp.eliminated) {
          originalOwner = pid;
          break;
        }
      }

      if (originalOwner === null) continue;

      const currentOwner = owner.playerId;
      const isUnderEnemyControl = currentOwner !== null && currentOwner !== originalOwner;

      switch (siege.state) {
        case SiegeState.NORMAL:
          if (isUnderEnemyControl) {
            siege.state = SiegeState.SIEGED;
            siege.attackerId = currentOwner;
            siege.siegeTicks = 0;
            this.eventBus?.emit({ type: 'siege_start', planetId: entityId, attackerId: currentOwner! });
          }
          break;

        case SiegeState.SIEGED:
          if (!isUnderEnemyControl) {
            // Defender retook capital
            siege.state = SiegeState.NORMAL;
            siege.attackerId = null;
            siege.siegeTicks = 0;
            this.eventBus?.emit({ type: 'siege_reset', planetId: entityId });
          } else {
            siege.siegeTicks++;
            if (siege.siegeTicks >= SIEGE_DURATION_TICKS) {
              siege.state = SiegeState.LAST_STAND;
              siege.lastStandTicks = 0;
              this.eventBus?.emit({ type: 'last_stand_start', planetId: entityId, defenderId: originalOwner });
            }
          }
          break;

        case SiegeState.LAST_STAND:
          if (!isUnderEnemyControl) {
            // Defender retook during Last Stand — they survive
            siege.state = SiegeState.NORMAL;
            siege.attackerId = null;
            siege.siegeTicks = 0;
            siege.lastStandTicks = 0;
            this.eventBus?.emit({ type: 'last_stand_survived', planetId: entityId, defenderId: originalOwner });
          } else {
            siege.lastStandTicks++;
            if (siege.lastStandTicks >= LAST_STAND_DURATION_TICKS) {
              // ELIMINATED
              siege.state = SiegeState.ELIMINATED;
              this.eliminatePlayer(world, originalOwner, siege.attackerId!, playerMap);
              // Convert Capital to Forge World
              planet.planetType = PlanetType.ForgeWorld;
              siege.state = SiegeState.NORMAL;
              siege.attackerId = null;
              siege.siegeTicks = 0;
              siege.lastStandTicks = 0;
            }
          }
          break;
      }
    }
  }

  private eliminatePlayer(
    world: World,
    eliminatedPlayerId: number,
    conquerorId: number,
    playerMap: Map<number, { entity: EntityId; comp: PlayerComponent }>
  ): void {
    const eliminated = playerMap.get(eliminatedPlayerId);
    if (eliminated) {
      eliminated.comp.eliminated = true;
    }

    // Transfer all planets to conqueror with 30% garrison drop
    const planets = world.query('Planet', 'Ownership', 'Garrison');
    for (const id of planets) {
      const owner = world.getComponent<OwnershipComponent>(id, 'Ownership')!;
      if (owner.playerId === eliminatedPlayerId) {
        owner.playerId = conquerorId;
        const garrison = world.getComponent<GarrisonComponent>(id, 'Garrison')!;
        garrison.armies *= (1 - GARRISON_DROP_ON_ELIMINATION);
        garrison.displayArmies = Math.floor(garrison.armies);
      }
    }

    this.eventBus?.emit({
      type: 'player_eliminated',
      eliminatedPlayerId,
      conquerorId,
    });
  }
}
