/**
 * THREATIO — Game Constants & Balance Config
 * All numeric values from design doc as named exports.
 */

// --- Tick & Timing ---
export const TICK_RATE_HZ = 2;
export const TICK_MS = 1000 / TICK_RATE_HZ; // 500ms
export const TARGET_FPS = 60;

// --- Army Generation ---
export const BASE_GEN_RATE = 0.8; // armies per tick for Normal planets
export const CAPITAL_GEN_BONUS = 1.2;
export const FORGE_WORLD_GEN_BONUS = 0.4;
export const ARMY_CAP_NORMAL = 99;
export const ARMY_CAP_CAPITAL = 50;

// --- Supply Chain ---
export const SUPPLY_BFS_DEPTH_CAP = 8;
export const SUPPLY_FULL = 1.0;
export const SUPPLY_AGRI_CONTESTED = 0.75;
export const SUPPLY_CONTESTED = 0.5;
export const SUPPLY_CUT = 0.0;
export const SUPPLY_DEBOUNCE_TICKS = 2;
export const OCEAN_WORLD_DEPTH_BONUS = 1;

// --- Combat ---
export const ATTACKER_BONUS_FULL_SUPPLY = 0.10;
export const ATTACKER_BONUS_PARTIAL_SUPPLY = 0.05;
export const ATTACKER_BONUS_CUT_SUPPLY = 0.0;
export const ASTEROID_BELT_DEFENSE_BONUS = 0.15;

// --- Fleet Movement ---
export const BASE_FLEET_SPEED = 1.0; // progress per tick (1 hop per tick for adjacent)
export const GAS_GIANT_SPEED_BONUS = 0.20;
export const TRANSIT_CORRIDOR_SPEED_BONUS = 0.15;
export const QUICK_FLICK_PERCENT = 0.50;

// --- Siege ---
export const SIEGE_DURATION_TICKS = 40; // 20 seconds at 2Hz
export const LAST_STAND_DURATION_TICKS = 16; // 8 seconds at 2Hz
export const LAST_STAND_BUFFER_TICKS = 17; // 8.4s internal (clock-skew buffer)
export const GARRISON_DROP_ON_ELIMINATION = 0.30;
export const SIEGE_RETAKE_WINDOW_TICKS = 2;
export const CLOCK_SKEW_TOLERANCE_MS = 300;

// --- BLITZ Order ---
export const BLITZ_LOCKOUT_TICKS = 120; // 60 seconds at 2Hz
export const BLITZ_ACTIVATION_MS = 800;
export const BLITZ_DURATION_TICKS = 20; // 10 seconds at 2Hz
export const BLITZ_ATTACK_BONUS = 0.50;

// --- Orders ---
export const COMMAND_RELAY_HOLD_TICKS = 20; // 10 seconds at 2Hz
export const COMMAND_RELAY_GRACE_TICKS = 10; // 5 seconds at 2Hz

export const ORDER_LOCKOUT_TICKS = 120; // 60 seconds at 2Hz

// --- Order Effects ---
export const RUPTURE_GARRISON_REDUCTION = 0.20;
export const OVERDRIVE_GEN_BONUS = 0.30;
export const OVERDRIVE_DURATION_TICKS = 30; // 15 seconds
export const EMBER_DEFENSE_BONUS = 0.30;
export const EMBER_DURATION_TICKS = 20; // 10 seconds
export const WARP_JAM_DURATION_TICKS = 16; // 8 seconds

// --- Sector Bonuses ---
export const INDUSTRIAL_SECTOR_BONUS = 0.2;
export const TRANSIT_SECTOR_SPEED_BONUS = 0.15;
export const BULWARK_DEFENSE_BONUS = 0.15;
export const DEEP_LOGISTICS_DEPTH_BONUS = 1;

// --- Networking ---
export const MAX_RETRANSMIT_DELTA = 0;
export const RECONNECT_TIMEOUT_S = 30;
export const DELTA_TARGET_BYTES = 260;

// --- Enums ---
export enum PlanetType {
  Normal = 'Normal',
  Capital = 'Capital',
  ForgeWorld = 'ForgeWorld',
  AgriWorld = 'AgriWorld',
  GasGiant = 'GasGiant',
  AsteroidBelt = 'AsteroidBelt',
  OceanWorld = 'OceanWorld',
  CommandRelay = 'CommandRelay',
}

export enum OrderType {
  BLITZ = 'BLITZ',
  RUPTURE = 'RUPTURE',
  OVERDRIVE = 'OVERDRIVE',
  EMBER = 'EMBER',
  WARP_JAM = 'WARP_JAM',
}

export enum MatchPhase {
  LOBBY = 'LOBBY',
  PLAYING = 'PLAYING',
  ENDED = 'ENDED',
}

export enum SiegeState {
  NORMAL = 'NORMAL',
  SIEGED = 'SIEGED',
  LAST_STAND = 'LAST_STAND',
  ELIMINATED = 'ELIMINATED',
}

export enum PlayerColor {
  Blue = '#4488ff',
  Red = '#ff4444',
  Green = '#44ff88',
  Yellow = '#ffcc44',
  Purple = '#cc44ff',
  Cyan = '#44ffff',
}

export const PLAYER_COLORS = Object.values(PlayerColor);

/** Map planet type to generation rate bonus */
export function getPlanetGenBonus(type: PlanetType): number {
  switch (type) {
    case PlanetType.Capital: return CAPITAL_GEN_BONUS;
    case PlanetType.ForgeWorld: return FORGE_WORLD_GEN_BONUS;
    default: return 0;
  }
}

/** Map supply status to attacker bonus */
export function getAttackerBonus(supplyStatus: number): number {
  if (supplyStatus >= SUPPLY_FULL) return ATTACKER_BONUS_FULL_SUPPLY;
  if (supplyStatus >= SUPPLY_CONTESTED) return ATTACKER_BONUS_PARTIAL_SUPPLY;
  return ATTACKER_BONUS_CUT_SUPPLY;
}
