/**
 * THREATIO — Map Graph Data & Hand-Crafted Maps
 * Defines map layouts for 2-player and 4-player matches.
 */
import { PlanetType, OrderType, BASE_GEN_RATE, ARMY_CAP_NORMAL, ARMY_CAP_CAPITAL } from '@/config';
import { SectorBonusType } from '@/systems/SectorSystem';
import type { SectorDefinition } from '@/systems/SectorSystem';

export interface MapPlanetDef {
  id: number;
  name: string;
  type: PlanetType;
  x: number;
  y: number;
  radius: number;
  adjacentIds: number[];
  sectorId: string | null;
  startingOwner: number | null; // player slot index (0-based), null = neutral
  startingArmies: number;
  assignedOrder?: OrderType; // for CommandRelay planets
}

export interface MapSectorDef {
  id: string;
  name: string;
  bonusType: SectorBonusType;
  planetIds: number[];
}

export interface MapDefinition {
  name: string;
  playerCount: number;
  planets: MapPlanetDef[];
  sectors: MapSectorDef[];
}

/**
 * 2-Player Map: "Binary Star"
 * Symmetric layout with center contested zone.
 *
 *   [P1 Capital] -- [Forge] -- [Relay] -- [Forge] -- [P2 Capital]
 *         |           |          |           |          |
 *     [Asteroid]  [Normal]   [Gas]     [Normal]   [Asteroid]
 *         |           |          |           |          |
 *     [Normal] --- [Agri] -- [Ocean] -- [Agri] --- [Normal]
 */
export const MAP_2P_BINARY_STAR: MapDefinition = {
  name: 'Binary Star',
  playerCount: 2,
  planets: [
    // Player 1 sector (left)
    { id: 1, name: 'Alpha Prime', type: PlanetType.Capital, x: 150, y: 300, radius: 32, adjacentIds: [2, 4], sectorId: 'alpha', startingOwner: 0, startingArmies: 10 },
    { id: 2, name: 'Alpha Forge', type: PlanetType.ForgeWorld, x: 350, y: 300, radius: 26, adjacentIds: [1, 3, 5], sectorId: 'alpha', startingOwner: null, startingArmies: 0 },
    { id: 4, name: 'Alpha Belt', type: PlanetType.AsteroidBelt, x: 150, y: 500, radius: 22, adjacentIds: [1, 7], sectorId: 'alpha', startingOwner: null, startingArmies: 0 },

    // Center contested
    { id: 3, name: 'Nexus Relay', type: PlanetType.CommandRelay, x: 550, y: 300, radius: 28, adjacentIds: [2, 6, 8], sectorId: null, startingOwner: null, startingArmies: 5, assignedOrder: OrderType.RUPTURE },
    { id: 16, name: 'Warp Beacon', type: PlanetType.CommandRelay, x: 550, y: 700, radius: 26, adjacentIds: [9, 10, 15], sectorId: null, startingOwner: null, startingArmies: 4, assignedOrder: OrderType.WARP_JAM },
    { id: 5, name: 'Nebula Alpha', type: PlanetType.Normal, x: 350, y: 500, radius: 22, adjacentIds: [2, 9], sectorId: 'center', startingOwner: null, startingArmies: 3 },
    { id: 8, name: 'Rift Gate', type: PlanetType.GasGiant, x: 550, y: 500, radius: 30, adjacentIds: [3, 10], sectorId: 'center', startingOwner: null, startingArmies: 0 },
    { id: 10, name: 'Deep Ocean', type: PlanetType.OceanWorld, x: 450, y: 700, radius: 24, adjacentIds: [8, 9, 11, 16], sectorId: 'center', startingOwner: null, startingArmies: 0 },
    { id: 9, name: 'Harvest Alpha', type: PlanetType.AgriWorld, x: 350, y: 700, radius: 24, adjacentIds: [5, 7, 10, 16], sectorId: null, startingOwner: null, startingArmies: 0 },
    { id: 7, name: 'Outpost Alpha', type: PlanetType.Normal, x: 150, y: 700, radius: 22, adjacentIds: [4, 9], sectorId: null, startingOwner: null, startingArmies: 3 },

    // Player 2 sector (right)
    { id: 13, name: 'Beta Prime', type: PlanetType.Capital, x: 950, y: 300, radius: 32, adjacentIds: [6, 12], sectorId: 'beta', startingOwner: 1, startingArmies: 10 },
    { id: 6, name: 'Beta Forge', type: PlanetType.ForgeWorld, x: 750, y: 300, radius: 26, adjacentIds: [3, 13, 11], sectorId: 'beta', startingOwner: null, startingArmies: 0 },
    { id: 12, name: 'Beta Belt', type: PlanetType.AsteroidBelt, x: 950, y: 500, radius: 22, adjacentIds: [13, 14], sectorId: 'beta', startingOwner: null, startingArmies: 0 },
    { id: 11, name: 'Nebula Beta', type: PlanetType.Normal, x: 750, y: 500, radius: 22, adjacentIds: [6, 10], sectorId: 'center', startingOwner: null, startingArmies: 3 },
    { id: 14, name: 'Outpost Beta', type: PlanetType.Normal, x: 950, y: 700, radius: 22, adjacentIds: [12, 15], sectorId: null, startingOwner: null, startingArmies: 3 },
    { id: 15, name: 'Harvest Beta', type: PlanetType.AgriWorld, x: 750, y: 700, radius: 24, adjacentIds: [11, 14, 16], sectorId: null, startingOwner: null, startingArmies: 0 },
  ],
  sectors: [
    { id: 'alpha', name: 'Alpha Sector', bonusType: SectorBonusType.Industrial, planetIds: [1, 2, 4] },
    { id: 'beta', name: 'Beta Sector', bonusType: SectorBonusType.Industrial, planetIds: [13, 6, 12] },
    { id: 'center', name: 'Contested Core', bonusType: SectorBonusType.Transit, planetIds: [5, 8, 10, 11] },
  ],
};

/**
 * 4-Player Map: "Crucible"
 * 4 corner spawns with a central contested zone and 2 relays.
 */
export const MAP_4P_CRUCIBLE: MapDefinition = {
  name: 'Crucible',
  playerCount: 4,
  planets: [
    // P1 - top-left
    { id: 1, name: 'Ember Prime', type: PlanetType.Capital, x: 200, y: 200, radius: 32, adjacentIds: [2, 5], sectorId: 's1', startingOwner: 0, startingArmies: 10 },
    { id: 2, name: 'Ember Forge', type: PlanetType.ForgeWorld, x: 350, y: 200, radius: 24, adjacentIds: [1, 9], sectorId: 's1', startingOwner: null, startingArmies: 0 },
    { id: 5, name: 'Ember Guard', type: PlanetType.AsteroidBelt, x: 200, y: 350, radius: 22, adjacentIds: [1, 10], sectorId: 's1', startingOwner: null, startingArmies: 0 },

    // P2 - top-right
    { id: 3, name: 'Nova Prime', type: PlanetType.Capital, x: 900, y: 200, radius: 32, adjacentIds: [4, 7], sectorId: 's2', startingOwner: 1, startingArmies: 10 },
    { id: 4, name: 'Nova Forge', type: PlanetType.ForgeWorld, x: 750, y: 200, radius: 24, adjacentIds: [3, 9], sectorId: 's2', startingOwner: null, startingArmies: 0 },
    { id: 7, name: 'Nova Guard', type: PlanetType.AsteroidBelt, x: 900, y: 350, radius: 22, adjacentIds: [3, 12], sectorId: 's2', startingOwner: null, startingArmies: 0 },

    // P3 - bottom-left
    { id: 17, name: 'Void Prime', type: PlanetType.Capital, x: 200, y: 800, radius: 32, adjacentIds: [18, 16], sectorId: 's3', startingOwner: 2, startingArmies: 10 },
    { id: 18, name: 'Void Forge', type: PlanetType.ForgeWorld, x: 350, y: 800, radius: 24, adjacentIds: [17, 13], sectorId: 's3', startingOwner: null, startingArmies: 0 },
    { id: 16, name: 'Void Guard', type: PlanetType.AsteroidBelt, x: 200, y: 650, radius: 22, adjacentIds: [17, 10], sectorId: 's3', startingOwner: null, startingArmies: 0 },

    // P4 - bottom-right
    { id: 19, name: 'Pulse Prime', type: PlanetType.Capital, x: 900, y: 800, radius: 32, adjacentIds: [20, 15], sectorId: 's4', startingOwner: 3, startingArmies: 10 },
    { id: 20, name: 'Pulse Forge', type: PlanetType.ForgeWorld, x: 750, y: 800, radius: 24, adjacentIds: [19, 13], sectorId: 's4', startingOwner: null, startingArmies: 0 },
    { id: 15, name: 'Pulse Guard', type: PlanetType.AsteroidBelt, x: 900, y: 650, radius: 22, adjacentIds: [19, 12], sectorId: 's4', startingOwner: null, startingArmies: 0 },

    // Center contested zone
    { id: 9, name: 'Nexus Alpha', type: PlanetType.CommandRelay, x: 550, y: 300, radius: 28, adjacentIds: [2, 4, 11], sectorId: null, startingOwner: null, startingArmies: 5, assignedOrder: OrderType.OVERDRIVE },
    { id: 10, name: 'Crossroads West', type: PlanetType.Normal, x: 350, y: 500, radius: 22, adjacentIds: [5, 11, 16], sectorId: 'core', startingOwner: null, startingArmies: 3 },
    { id: 11, name: 'Core Rift', type: PlanetType.GasGiant, x: 550, y: 500, radius: 30, adjacentIds: [9, 10, 12, 13], sectorId: 'core', startingOwner: null, startingArmies: 0 },
    { id: 12, name: 'Crossroads East', type: PlanetType.Normal, x: 750, y: 500, radius: 22, adjacentIds: [7, 11, 15], sectorId: 'core', startingOwner: null, startingArmies: 3 },
    { id: 13, name: 'Nexus Beta', type: PlanetType.CommandRelay, x: 550, y: 700, radius: 28, adjacentIds: [18, 20, 11], sectorId: null, startingOwner: null, startingArmies: 5, assignedOrder: OrderType.EMBER },
    { id: 14, name: 'Deep Void', type: PlanetType.OceanWorld, x: 550, y: 150, radius: 24, adjacentIds: [9], sectorId: null, startingOwner: null, startingArmies: 0 },
  ],
  sectors: [
    { id: 's1', name: 'Ember Sector', bonusType: SectorBonusType.Industrial, planetIds: [1, 2, 5] },
    { id: 's2', name: 'Nova Sector', bonusType: SectorBonusType.Industrial, planetIds: [3, 4, 7] },
    { id: 's3', name: 'Void Sector', bonusType: SectorBonusType.Industrial, planetIds: [17, 18, 16] },
    { id: 's4', name: 'Pulse Sector', bonusType: SectorBonusType.Industrial, planetIds: [19, 20, 15] },
    { id: 'core', name: 'Core Nexus', bonusType: SectorBonusType.Transit, planetIds: [10, 11, 12] },
  ],
};

export const ALL_MAPS: MapDefinition[] = [MAP_2P_BINARY_STAR, MAP_4P_CRUCIBLE];

export function getMapForPlayerCount(count: number): MapDefinition {
  if (count <= 2) return MAP_2P_BINARY_STAR;
  return MAP_4P_CRUCIBLE;
}

export function getMapByName(name: string): MapDefinition | undefined {
  return ALL_MAPS.find(m => m.name === name);
}
