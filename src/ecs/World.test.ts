/**
 * THREATIO — ECS Framework Tests
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { World } from '@/ecs';
import type { Component } from '@/ecs';

interface TestComponent extends Component {
  type: 'Test';
  value: number;
}

interface OtherComponent extends Component {
  type: 'Other';
  label: string;
}

describe('World', () => {
  let world: World;

  beforeEach(() => {
    world = new World();
  });

  it('creates entities with unique IDs', () => {
    const id1 = world.createEntity();
    const id2 = world.createEntity();
    expect(id1).not.toBe(id2);
  });

  it('adds and retrieves components', () => {
    const id = world.createEntity();
    const comp: TestComponent = { type: 'Test', value: 42 };
    world.addComponent(id, comp);
    const retrieved = world.getComponent<TestComponent>(id, 'Test');
    expect(retrieved).toBeDefined();
    expect(retrieved!.value).toBe(42);
  });

  it('queries entities by component types', () => {
    const id1 = world.createEntity();
    const id2 = world.createEntity();
    const id3 = world.createEntity();

    world.addComponent(id1, { type: 'Test', value: 1 } as TestComponent);
    world.addComponent(id1, { type: 'Other', label: 'a' } as OtherComponent);
    world.addComponent(id2, { type: 'Test', value: 2 } as TestComponent);
    world.addComponent(id3, { type: 'Other', label: 'b' } as OtherComponent);

    const withTest = world.query('Test');
    expect(withTest).toHaveLength(2);
    expect(withTest).toContain(id1);
    expect(withTest).toContain(id2);

    const withBoth = world.query('Test', 'Other');
    expect(withBoth).toHaveLength(1);
    expect(withBoth[0]).toBe(id1);
  });

  it('destroys entities', () => {
    const id = world.createEntity();
    world.addComponent(id, { type: 'Test', value: 1 } as TestComponent);
    expect(world.entityExists(id)).toBe(true);

    world.destroyEntity(id);
    expect(world.entityExists(id)).toBe(false);
    expect(world.query('Test')).toHaveLength(0);
  });

  it('removes components', () => {
    const id = world.createEntity();
    world.addComponent(id, { type: 'Test', value: 1 } as TestComponent);
    expect(world.hasComponent(id, 'Test')).toBe(true);

    world.removeComponent(id, 'Test');
    expect(world.hasComponent(id, 'Test')).toBe(false);
  });

  it('runs systems on update', () => {
    let called = false;
    world.addSystem({
      update: () => { called = true; },
    });
    world.update(1);
    expect(called).toBe(true);
  });
});
