/**
 * THREATIO — Fleet, Combat & Player Components
 */
import { Component } from '@/ecs';
import { OrderType, SiegeState } from '@/config';

export interface FleetComponent extends Component {
  type: 'Fleet';
  ownerId: number;
  armies: number;
  sourcePlanetId: number;
  targetPlanetId: number;
  progress: number;       // 0.0 to 1.0
  totalDistance: number;   // in hops (usually 1)
  speed: number;           // progress per tick
  supplyAtLaunch: number;  // snapshotted supply status
}

export interface PlayerComponent extends Component {
  type: 'Player';
  playerId: number;
  name: string;
  color: string;
  capitalEntityId: number;
  isBot: boolean;
  botDifficulty: 'Fodder' | 'Rival' | 'Warlord' | null;
  eliminated: boolean;
  blitzUsed: boolean;
  blitzActive: boolean;
  blitzRemainingTicks: number;
  orderSlot: OrderType | null;
  orderActive: boolean;
  orderRemainingTicks: number;
  territoryCount: number;
  totalArmies: number;
}

export function createFleet(
  ownerId: number,
  armies: number,
  sourcePlanetId: number,
  targetPlanetId: number,
  totalDistance: number,
  speed: number,
  supplyAtLaunch: number
): FleetComponent {
  return {
    type: 'Fleet',
    ownerId,
    armies,
    sourcePlanetId,
    targetPlanetId,
    progress: 0,
    totalDistance,
    speed,
    supplyAtLaunch,
  };
}

export function createPlayer(
  playerId: number,
  name: string,
  color: string,
  capitalEntityId: number,
  isBot: boolean = false,
  botDifficulty: 'Fodder' | 'Rival' | 'Warlord' | null = null
): PlayerComponent {
  return {
    type: 'Player',
    playerId,
    name,
    color,
    capitalEntityId,
    isBot,
    botDifficulty,
    eliminated: false,
    blitzUsed: false,
    blitzActive: false,
    blitzRemainingTicks: 0,
    orderSlot: null,
    orderActive: false,
    orderRemainingTicks: 0,
    territoryCount: 0,
    totalArmies: 0,
  };
}
