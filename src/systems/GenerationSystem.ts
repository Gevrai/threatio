/**
 * THREATIO — Army Generation System
 * Generates armies on owned planets each tick, scaled by supply status.
 */
import { World, System } from '@/ecs';
import {
  OwnershipComponent, GarrisonComponent, SupplyComponent,
  GenerationComponent, PlanetComponent,
} from '@/components';
import {
  BASE_GEN_RATE, getPlanetGenBonus, ARMY_CAP_NORMAL, ARMY_CAP_CAPITAL,
  PlanetType, OVERDRIVE_GEN_BONUS, INDUSTRIAL_SECTOR_BONUS,
} from '@/config';
import type { PlayerComponent } from '@/components';

export class GenerationSystem implements System {
  update(world: World, _dt: number): void {
    const planets = world.query('Planet', 'Ownership', 'Garrison', 'Supply', 'Generation');
    const players = world.query('Player');

    // Build a player lookup
    const playerMap = new Map<number, PlayerComponent>();
    for (const pId of players) {
      const p = world.getComponent<PlayerComponent>(pId, 'Player')!;
      playerMap.set(p.playerId, p);
    }

    for (const entityId of planets) {
      const owner = world.getComponent<OwnershipComponent>(entityId, 'Ownership')!;
      if (owner.playerId === null) continue; // neutral planets don't generate

      const planet = world.getComponent<PlanetComponent>(entityId, 'Planet')!;
      const garrison = world.getComponent<GarrisonComponent>(entityId, 'Garrison')!;
      const supply = world.getComponent<SupplyComponent>(entityId, 'Supply')!;
      const gen = world.getComponent<GenerationComponent>(entityId, 'Generation')!;

      const player = playerMap.get(owner.playerId);

      // Compute generation rate
      const baseRate = gen.baseRate;
      const typeBonus = getPlanetGenBonus(planet.planetType);
      let totalRate = (baseRate + typeBonus) * supply.status;

      // OVERDRIVE order bonus
      if (player?.orderActive && player.orderSlot === 'OVERDRIVE') {
        totalRate *= (1 + OVERDRIVE_GEN_BONUS);
      }

      gen.effectiveRate = totalRate;

      // Cap based on planet type
      const cap = planet.planetType === PlanetType.Capital ? ARMY_CAP_CAPITAL : garrison.cap;

      if (garrison.armies < cap) {
        garrison.armies = Math.min(cap, garrison.armies + totalRate);
      }
      garrison.displayArmies = Math.floor(garrison.armies);
    }
  }
}
