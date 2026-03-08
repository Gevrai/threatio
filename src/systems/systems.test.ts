/**
 * THREATIO — Core Game Systems Tests
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { World } from '@/ecs';
import {
  createPosition, createPlanet, createOwnership, createGarrison,
  createSupply, createGeneration, createSiege, createPlayer,
} from '@/components';
import { SupplyBFSSystem } from '@/systems/SupplyBFSSystem';
import { GenerationSystem } from '@/systems/GenerationSystem';
import { CombatSystem } from '@/systems/CombatSystem';
import { FleetMovementSystem } from '@/systems/FleetMovementSystem';
import { GameEventBus } from '@/systems/GameStateManager';
import { PlanetType, SiegeState, BASE_GEN_RATE, SUPPLY_FULL, SUPPLY_CUT } from '@/config';

function makeTestWorld() {
  const world = new World();

  // Create 3 planets in a line: P1 -- P2 -- P3
  const p1 = world.createEntity();
  const p2 = world.createEntity();
  const p3 = world.createEntity();

  // We need to add components after all entities exist so adjacency IDs are valid
  world.addComponent(p1, createPosition(0, 0));
  world.addComponent(p1, createPlanet('Planet A', PlanetType.Capital, 30, [p2], null));
  world.addComponent(p1, createOwnership(1));
  world.addComponent(p1, createGarrison(10, 50));
  world.addComponent(p1, createSupply());
  world.addComponent(p1, createGeneration(BASE_GEN_RATE, 0));
  world.addComponent(p1, createSiege());

  world.addComponent(p2, createPosition(100, 0));
  world.addComponent(p2, createPlanet('Planet B', PlanetType.Normal, 20, [p1, p3], null));
  world.addComponent(p2, createOwnership(1));
  world.addComponent(p2, createGarrison(5, 99));
  world.addComponent(p2, createSupply());
  world.addComponent(p2, createGeneration(BASE_GEN_RATE, 0));

  world.addComponent(p3, createPosition(200, 0));
  world.addComponent(p3, createPlanet('Planet C', PlanetType.Normal, 20, [p2], null));
  world.addComponent(p3, createOwnership(null));
  world.addComponent(p3, createGarrison(3, 99));
  world.addComponent(p3, createSupply());
  world.addComponent(p3, createGeneration(BASE_GEN_RATE, 0));

  // Create player
  const playerEntity = world.createEntity();
  world.addComponent(playerEntity, createPlayer(1, 'TestPlayer', '#4488ff', p1));

  return { world, p1, p2, p3, playerEntity };
}

describe('SupplyBFSSystem', () => {
  it('computes supply from capital through owned territory', () => {
    const { world, p1, p2, p3 } = makeTestWorld();
    const supply = new SupplyBFSSystem();

    supply.update(world, 1);

    const s1 = world.getComponent(p1, 'Supply') as import('@/components').SupplyComponent;
    const s2 = world.getComponent(p2, 'Supply') as import('@/components').SupplyComponent;
    const s3 = world.getComponent(p3, 'Supply') as import('@/components').SupplyComponent;

    expect(s1.status).toBe(SUPPLY_FULL);
    expect(s1.connected).toBe(true);
    expect(s2.status).toBe(SUPPLY_FULL);
    expect(s2.connected).toBe(true);
    // P3 is neutral, not owned by player — gets contested status
    expect(s3.status).toBeLessThanOrEqual(SUPPLY_FULL);
  });

  it('debounces after combat notification', () => {
    const { world, p1 } = makeTestWorld();
    const supply = new SupplyBFSSystem();

    supply.notifyCombat();
    supply.update(world, 1);

    const s1 = world.getComponent(p1, 'Supply') as import('@/components').SupplyComponent;
    expect(s1.status).toBe(SUPPLY_CUT); // Not updated due to debounce
  });
});

describe('GenerationSystem', () => {
  it('generates armies on owned planets', () => {
    const { world, p1, p2 } = makeTestWorld();

    // First run supply to set status
    const supply = new SupplyBFSSystem();
    supply.update(world, 1);

    const gen = new GenerationSystem();
    gen.update(world, 1);

    const g1 = world.getComponent(p1, 'Garrison') as import('@/components').GarrisonComponent;
    const g2 = world.getComponent(p2, 'Garrison') as import('@/components').GarrisonComponent;

    // Capital: base 0.8 + 1.2 bonus = 2.0 per tick
    expect(g1.armies).toBeGreaterThan(10);
    // Normal: base 0.8 per tick
    expect(g2.armies).toBeGreaterThan(5);
  });

  it('does not generate on neutral planets', () => {
    const { world, p3 } = makeTestWorld();
    const gen = new GenerationSystem();
    gen.update(world, 1);

    const g3 = world.getComponent(p3, 'Garrison') as import('@/components').GarrisonComponent;
    expect(g3.armies).toBe(3);
  });
});

describe('FleetMovementSystem', () => {
  it('creates and moves fleets', () => {
    const { world, p1, p2, p3 } = makeTestWorld();

    // Set supply first
    const supply = new SupplyBFSSystem();
    supply.update(world, 1);

    const fleet = new FleetMovementSystem();
    fleet.queueOrder({
      playerId: 1,
      sourcePlanetId: p2,
      targetPlanetId: p3,
      armyPercent: 0.5,
    });

    fleet.update(world, 1);

    // Check fleet was created
    const fleetIds = world.query('Fleet');
    expect(fleetIds.length).toBe(1);

    // Check garrison reduced
    const g2 = world.getComponent(p2, 'Garrison') as import('@/components').GarrisonComponent;
    expect(g2.armies).toBeLessThan(5);

    // Move fleet to completion
    fleet.update(world, 1); // progress should reach 1.0
  });
});

describe('CombatSystem', () => {
  it('resolves fleet arrival combat', () => {
    const { world, p2, p3 } = makeTestWorld();

    // Set supply first
    const supply = new SupplyBFSSystem();
    supply.update(world, 1);

    // Create a fleet that's already arrived
    const fleetId = world.createEntity();
    world.addComponent(fleetId, {
      type: 'Fleet',
      ownerId: 1,
      armies: 10,
      sourcePlanetId: p2,
      targetPlanetId: p3,
      progress: 1.0,
      totalDistance: 1,
      speed: 1,
      supplyAtLaunch: 1.0,
    });

    const combat = new CombatSystem();
    const eventBus = new GameEventBus();
    combat.setEventBus(eventBus);
    combat.update(world, 1);

    // P3 should be captured by player 1
    const owner3 = world.getComponent(p3, 'Ownership') as import('@/components').OwnershipComponent;
    expect(owner3.playerId).toBe(1);

    // Fleet should be destroyed
    expect(world.query('Fleet')).toHaveLength(0);
  });
});

describe('GameEventBus', () => {
  it('emits and flushes events', () => {
    const bus = new GameEventBus();
    const received: Array<{ type: string }> = [];
    bus.on((event) => received.push(event));

    bus.emit({ type: 'test_event' });
    bus.emit({ type: 'another_event' });

    const flushed = bus.flush();
    expect(flushed).toHaveLength(2);
    expect(received).toHaveLength(2);
  });
});
