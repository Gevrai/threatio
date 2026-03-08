/**
 * THREATIO — Planet & Map Components
 */
import { Component } from '@/ecs';
import { PlanetType, OrderType, SiegeState } from '@/config';

export interface PositionComponent extends Component {
  type: 'Position';
  x: number;
  y: number;
}

export interface PlanetComponent extends Component {
  type: 'Planet';
  name: string;
  planetType: PlanetType;
  radius: number;
  adjacentPlanetIds: number[];
  sectorId: string | null;
}

export interface OwnershipComponent extends Component {
  type: 'Ownership';
  playerId: number | null; // null = neutral
}

export interface GarrisonComponent extends Component {
  type: 'Garrison';
  armies: number;        // fractional internal
  displayArmies: number; // floor for display
  cap: number;           // 99 or 50 for capitals
}

export interface SupplyComponent extends Component {
  type: 'Supply';
  status: number;        // 1.0 / 0.75 / 0.5 / 0.0
  hopsToCapital: number; // -1 if cut
  connected: boolean;
}

export interface GenerationComponent extends Component {
  type: 'Generation';
  baseRate: number;
  bonusRate: number;
  effectiveRate: number; // computed each tick
}

export interface SectorMemberComponent extends Component {
  type: 'SectorMember';
  sectorId: string;
}

export interface CommandRelayComponent extends Component {
  type: 'CommandRelay';
  assignedOrder: OrderType;
  heldByPlayer: number | null;
  holdTicks: number;     // ticks held by current holder
  gracePlayer: number | null;
  graceTicks: number;    // remaining grace ticks after losing
}

export interface SiegeComponent extends Component {
  type: 'Siege';
  state: SiegeState;
  attackerId: number | null;
  siegeTicks: number;        // ticks elapsed in siege
  lastStandTicks: number;   // ticks elapsed in last stand
}

export function createPosition(x: number, y: number): PositionComponent {
  return { type: 'Position', x, y };
}

export function createPlanet(
  name: string,
  planetType: PlanetType,
  radius: number,
  adjacentPlanetIds: number[],
  sectorId: string | null = null
): PlanetComponent {
  return { type: 'Planet', name, planetType, radius, adjacentPlanetIds, sectorId };
}

export function createOwnership(playerId: number | null): OwnershipComponent {
  return { type: 'Ownership', playerId };
}

export function createGarrison(armies: number, cap: number): GarrisonComponent {
  return { type: 'Garrison', armies, displayArmies: Math.floor(armies), cap };
}

export function createSupply(): SupplyComponent {
  return { type: 'Supply', status: 0, hopsToCapital: -1, connected: false };
}

export function createGeneration(baseRate: number, bonusRate: number): GenerationComponent {
  return { type: 'Generation', baseRate, bonusRate, effectiveRate: 0 };
}

export function createSectorMember(sectorId: string): SectorMemberComponent {
  return { type: 'SectorMember', sectorId };
}

export function createCommandRelay(assignedOrder: OrderType): CommandRelayComponent {
  return {
    type: 'CommandRelay',
    assignedOrder,
    heldByPlayer: null,
    holdTicks: 0,
    gracePlayer: null,
    graceTicks: 0,
  };
}

export function createSiege(): SiegeComponent {
  return {
    type: 'Siege',
    state: SiegeState.NORMAL,
    attackerId: null,
    siegeTicks: 0,
    lastStandTicks: 0,
  };
}
