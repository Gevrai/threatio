/**
 * THREATIO — Fleet Movement & Dispatch System
 * Handles fleet creation and travel progress per tick.
 */
import { World, System, EntityId } from '@/ecs';
import {
  FleetComponent, PlanetComponent, OwnershipComponent,
  GarrisonComponent, SupplyComponent, PositionComponent,
  createFleet,
} from '@/components';
import type { PlayerComponent } from '@/components';
import {
  BASE_FLEET_SPEED, GAS_GIANT_SPEED_BONUS, TRANSIT_CORRIDOR_SPEED_BONUS,
  PlanetType, QUICK_FLICK_PERCENT,
} from '@/config';

export interface FleetOrder {
  playerId: number;
  sourcePlanetId: EntityId;
  targetPlanetId: EntityId;
  armyPercent: number; // 0.0 to 1.0
}

export class FleetMovementSystem implements System {
  private pendingOrders: FleetOrder[] = [];

  queueOrder(order: FleetOrder): void {
    this.pendingOrders.push(order);
  }

  update(world: World, _dt: number): void {
    // Process pending fleet orders
    this.processPendingOrders(world);

    // Move all existing fleets
    const fleetIds = world.query('Fleet');
    for (const fId of fleetIds) {
      const fleet = world.getComponent<FleetComponent>(fId, 'Fleet')!;
      fleet.progress += fleet.speed / fleet.totalDistance;
      fleet.progress = Math.min(fleet.progress, 1.0);
    }
  }

  private processPendingOrders(world: World): void {
    const players = world.query('Player');
    const playerMap = new Map<number, PlayerComponent>();
    for (const pId of players) {
      const p = world.getComponent<import('@/components').PlayerComponent>(pId, 'Player')!;
      playerMap.set(p.playerId, p);
    }

    for (const order of this.pendingOrders) {
      const { playerId, sourcePlanetId, targetPlanetId, armyPercent } = order;

      if (!world.entityExists(sourcePlanetId) || !world.entityExists(targetPlanetId)) continue;

      const sourceOwner = world.getComponent<OwnershipComponent>(sourcePlanetId, 'Ownership');
      if (!sourceOwner || sourceOwner.playerId !== playerId) continue;

      const garrison = world.getComponent<GarrisonComponent>(sourcePlanetId, 'Garrison');
      if (!garrison || garrison.armies < 1) continue;

      const planet = world.getComponent<PlanetComponent>(sourcePlanetId, 'Planet');
      if (!planet) continue;

      // Check adjacency
      if (!planet.adjacentPlanetIds.includes(targetPlanetId)) continue;

      // Check WARP JAM
      const player = playerMap.get(playerId);
      // (WARP_JAM prevents sending from a jammed planet - handled by order system external check)

      // Calculate armies to send
      const armiesToSend = Math.max(1, Math.floor(garrison.armies * armyPercent));
      if (armiesToSend >= garrison.armies) continue; // Must leave at least 1

      garrison.armies -= armiesToSend;
      garrison.displayArmies = Math.floor(garrison.armies);

      // Get supply status at launch
      const supply = world.getComponent<SupplyComponent>(sourcePlanetId, 'Supply');
      const supplyAtLaunch = supply?.status ?? 0;

      // Calculate speed (check for Gas Giant bonus)
      let speed = BASE_FLEET_SPEED;
      if (planet.planetType === PlanetType.GasGiant) {
        speed *= (1 + GAS_GIANT_SPEED_BONUS);
      }

      // Create fleet entity
      const fleetId = world.createEntity();
      const fleetComp = createFleet(
        playerId, armiesToSend, sourcePlanetId, targetPlanetId,
        1.0, // totalDistance in hops (adjacent = 1)
        speed,
        supplyAtLaunch
      );
      world.addComponent(fleetId, fleetComp);

      // Add position for rendering (interpolated between source and target)
      const srcPos = world.getComponent<PositionComponent>(sourcePlanetId, 'Position');
      if (srcPos) {
        world.addComponent(fleetId, { type: 'Position', x: srcPos.x, y: srcPos.y } as PositionComponent);
      }
    }

    this.pendingOrders = [];
  }
}
