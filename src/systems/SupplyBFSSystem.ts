/**
 * THREATIO — Supply Chain BFS System
 * Computes supply status for all planets via BFS from Capital.
 */
import { World, System, EntityId } from '@/ecs';
import {
  PlanetComponent, OwnershipComponent, SupplyComponent,
} from '@/components';
import {
  SUPPLY_BFS_DEPTH_CAP, SUPPLY_FULL, SUPPLY_CUT,
  SUPPLY_CONTESTED, SUPPLY_AGRI_CONTESTED,
  OCEAN_WORLD_DEPTH_BONUS, SUPPLY_DEBOUNCE_TICKS,
  DEEP_LOGISTICS_DEPTH_BONUS,
  PlanetType,
} from '@/config';
import type { SectorSystem } from './SectorSystem';
import { SectorBonusType } from './SectorSystem';

export class SupplyBFSSystem implements System {
  private combatDebounce = 0;
  private sectorSystem: SectorSystem | null = null;

  setSectorSystem(ss: SectorSystem): void { this.sectorSystem = ss; }

  notifyCombat(): void {
    this.combatDebounce = SUPPLY_DEBOUNCE_TICKS;
  }

  update(world: World, _dt: number): void {
    if (this.combatDebounce > 0) {
      this.combatDebounce--;
      return;
    }

    const planetIds = world.query('Planet', 'Ownership', 'Supply');

    // Reset all supply
    for (const id of planetIds) {
      const supply = world.getComponent<SupplyComponent>(id, 'Supply')!;
      supply.status = SUPPLY_CUT;
      supply.hopsToCapital = -1;
      supply.connected = false;
    }

    // Find all player capitals and run BFS from each
    const players = world.query('Player');
    for (const playerEntityId of players) {
      const player = world.getComponent<import('@/components').PlayerComponent>(playerEntityId, 'Player')!;
      if (player.eliminated) continue;

      const capitalId = player.capitalEntityId;
      if (!world.entityExists(capitalId)) continue;

      const capitalOwner = world.getComponent<OwnershipComponent>(capitalId, 'Ownership');
      if (!capitalOwner || capitalOwner.playerId !== player.playerId) continue;

      this.bfsFromCapital(world, capitalId, player.playerId, planetIds);
    }
  }

  private bfsFromCapital(world: World, capitalId: EntityId, playerId: number, allPlanets: EntityId[]): void {
    // Check for Ocean World and Deep Logistics depth extensions
    const maxDepth = this.getMaxDepth(world, playerId, allPlanets);

    const queue: Array<{ id: EntityId; depth: number }> = [{ id: capitalId, depth: 0 }];
    const visited = new Set<EntityId>();
    visited.add(capitalId);

    // Set capital as fully supplied
    const capitalSupply = world.getComponent<SupplyComponent>(capitalId, 'Supply')!;
    capitalSupply.status = SUPPLY_FULL;
    capitalSupply.hopsToCapital = 0;
    capitalSupply.connected = true;

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current.depth >= maxDepth) continue;

      const planet = world.getComponent<PlanetComponent>(current.id, 'Planet')!;

      for (const adjId of planet.adjacentPlanetIds) {
        if (visited.has(adjId) || !world.entityExists(adjId)) continue;
        visited.add(adjId);

        const adjOwner = world.getComponent<OwnershipComponent>(adjId, 'Ownership');
        if (!adjOwner) continue;

        const adjSupply = world.getComponent<SupplyComponent>(adjId, 'Supply')!;
        const adjPlanet = world.getComponent<PlanetComponent>(adjId, 'Planet');

        if (adjOwner.playerId === playerId) {
          // Owned by player — fully supplied
          adjSupply.status = SUPPLY_FULL;
          adjSupply.hopsToCapital = current.depth + 1;
          adjSupply.connected = true;
          queue.push({ id: adjId, depth: current.depth + 1 });
        } else if (adjOwner.playerId === null) {
          // Neutral — contested supply path passes through
          // Check if adjacent to an Agri World owned by this player
          const isAgriAdjacent = this.hasAdjacentAgri(world, adjId, playerId);
          adjSupply.status = Math.max(adjSupply.status, isAgriAdjacent ? SUPPLY_AGRI_CONTESTED : SUPPLY_CONTESTED);
          adjSupply.hopsToCapital = current.depth + 1;
        }
      }
    }
  }

  private getMaxDepth(world: World, playerId: number, allPlanets: EntityId[]): number {
    let depth = SUPPLY_BFS_DEPTH_CAP;
    for (const id of allPlanets) {
      const owner = world.getComponent<OwnershipComponent>(id, 'Ownership')!;
      if (owner.playerId !== playerId) continue;
      const planet = world.getComponent<PlanetComponent>(id, 'Planet')!;
      if (planet.planetType === PlanetType.OceanWorld) {
        depth += OCEAN_WORLD_DEPTH_BONUS;
      }
      // DeepLogistics sector bonus: +1 supply depth
      if (this.sectorSystem && planet.sectorId) {
        if (this.sectorSystem.playerHasSectorBonus(planet.sectorId, playerId, SectorBonusType.DeepLogistics)) {
          depth += DEEP_LOGISTICS_DEPTH_BONUS;
          break; // only apply once per player
        }
      }
    }
    return depth;
  }

  private hasAdjacentAgri(world: World, planetId: EntityId, playerId: number): boolean {
    const planet = world.getComponent<PlanetComponent>(planetId, 'Planet')!;
    for (const adjId of planet.adjacentPlanetIds) {
      if (!world.entityExists(adjId)) continue;
      const adjOwner = world.getComponent<OwnershipComponent>(adjId, 'Ownership');
      const adjPlanet = world.getComponent<PlanetComponent>(adjId, 'Planet');
      if (adjOwner?.playerId === playerId && adjPlanet?.planetType === PlanetType.AgriWorld) {
        return true;
      }
    }
    return false;
  }
}
