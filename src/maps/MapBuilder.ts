/**
 * THREATIO — Map Builder
 * Creates ECS entities from a map definition.
 */
import { World, EntityId } from '@/ecs';
import {
  createPosition, createPlanet, createOwnership, createGarrison,
  createSupply, createGeneration, createSiege, createCommandRelay,
  createSectorMember, createPlayer,
} from '@/components';
import {
  PlanetType, BASE_GEN_RATE, ARMY_CAP_NORMAL, ARMY_CAP_CAPITAL,
  PLAYER_COLORS,
} from '@/config';
import type { MapDefinition, MapPlanetDef } from './MapDefinitions';
import type { SectorDefinition } from '@/systems/SectorSystem';

export interface MapBuildResult {
  planetEntityMap: Map<number, EntityId>; // mapId -> entityId
  playerEntityIds: EntityId[];
  sectors: SectorDefinition[];
}

export function buildMap(
  world: World,
  mapDef: MapDefinition,
  playerNames: string[],
  botSlots: Array<{ name: string; difficulty: 'Fodder' | 'Rival' | 'Warlord' }>
): MapBuildResult {
  const spawnSlots = mapDef.planets.filter(p => p.startingOwner !== null).length;

  // Clamp human players and bots to available spawn slots
  const effectiveHumans = Math.min(playerNames.length, spawnSlots);
  const effectiveNames = playerNames.slice(0, effectiveHumans);
  const effectiveBots = Math.max(0, Math.min(spawnSlots - effectiveHumans, botSlots.length));
  const usedBotSlots = botSlots.slice(0, effectiveBots);

  const planetEntityMap = new Map<number, EntityId>();

  // First pass: create entities and map IDs
  for (const pDef of mapDef.planets) {
    const entityId = world.createEntity();
    planetEntityMap.set(pDef.id, entityId);
  }

  // Second pass: set up components (now we can resolve adjacency)
  for (const pDef of mapDef.planets) {
    const entityId = planetEntityMap.get(pDef.id)!;
    const adjacentEntityIds = pDef.adjacentIds.map(id => planetEntityMap.get(id)!);

    world.addComponent(entityId, createPosition(pDef.x, pDef.y));
    world.addComponent(entityId, createPlanet(pDef.name, pDef.type, pDef.radius, adjacentEntityIds, pDef.sectorId));
    world.addComponent(entityId, createOwnership(null));
    world.addComponent(entityId, createGarrison(
      pDef.startingArmies,
      pDef.type === PlanetType.Capital ? ARMY_CAP_CAPITAL : ARMY_CAP_NORMAL
    ));
    world.addComponent(entityId, createSupply());
    world.addComponent(entityId, createGeneration(BASE_GEN_RATE, 0));

    if (pDef.type === PlanetType.Capital) {
      world.addComponent(entityId, createSiege());
    }

    if (pDef.type === PlanetType.CommandRelay && pDef.assignedOrder) {
      world.addComponent(entityId, createCommandRelay(pDef.assignedOrder));
    }

    if (pDef.sectorId) {
      world.addComponent(entityId, createSectorMember(pDef.sectorId));
    }
  }

  // Create players and assign starting territories
  const playerEntityIds: EntityId[] = [];
  const finalPlayerCount = effectiveNames.length + usedBotSlots.length;

  for (let i = 0; i < finalPlayerCount; i++) {
    const isBot = i >= effectiveNames.length;
    const botIdx = i - effectiveNames.length;
    const name = isBot ? usedBotSlots[botIdx].name : effectiveNames[i];
    const color = PLAYER_COLORS[i % PLAYER_COLORS.length];

    // Find capital for this player slot
    const capitalDef = mapDef.planets.find(p => p.startingOwner === i && p.type === PlanetType.Capital);
    const capitalEntityId = capitalDef ? planetEntityMap.get(capitalDef.id)! : 0;

    const playerEntityId = world.createEntity();
    world.addComponent(playerEntityId, createPlayer(
      i + 1, // playerId (1-indexed)
      name,
      color,
      capitalEntityId,
      isBot,
      isBot ? usedBotSlots[botIdx].difficulty : null
    ));
    playerEntityIds.push(playerEntityId);

    // Set ownership of starting planets
    for (const pDef of mapDef.planets) {
      if (pDef.startingOwner === i) {
        const entityId = planetEntityMap.get(pDef.id)!;
        const ownership = world.getComponent<import('@/components').OwnershipComponent>(entityId, 'Ownership')!;
        ownership.playerId = i + 1; // 1-indexed
      }
    }
  }

  // Build sector definitions
  const sectors: SectorDefinition[] = mapDef.sectors.map(s => ({
    id: s.id,
    name: s.name,
    bonusType: s.bonusType,
    planetIds: s.planetIds.map(id => planetEntityMap.get(id)!),
  }));

  return { planetEntityMap, playerEntityIds, sectors };
}
