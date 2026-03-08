/**
 * THREATIO — ECS Framework
 * Minimal Entity-Component-System for real-time game simulation.
 */

export type EntityId = number;
export type ComponentType = string;

export interface Component {
  readonly type: ComponentType;
}

export class World {
  private nextId = 1;
  private entities = new Map<EntityId, Map<ComponentType, Component>>();
  private systems: System[] = [];

  createEntity(): EntityId {
    const id = this.nextId++;
    this.entities.set(id, new Map());
    return id;
  }

  destroyEntity(id: EntityId): void {
    this.entities.delete(id);
  }

  addComponent<T extends Component>(entityId: EntityId, component: T): void {
    const comps = this.entities.get(entityId);
    if (!comps) throw new Error(`Entity ${entityId} not found`);
    comps.set(component.type, component);
  }

  removeComponent(entityId: EntityId, type: ComponentType): void {
    this.entities.get(entityId)?.delete(type);
  }

  getComponent<T extends Component>(entityId: EntityId, type: ComponentType): T | undefined {
    return this.entities.get(entityId)?.get(type) as T | undefined;
  }

  hasComponent(entityId: EntityId, type: ComponentType): boolean {
    return this.entities.get(entityId)?.has(type) ?? false;
  }

  /** Query all entities that have ALL of the given component types */
  query(...types: ComponentType[]): EntityId[] {
    const result: EntityId[] = [];
    for (const [id, comps] of this.entities) {
      if (types.every(t => comps.has(t))) {
        result.push(id);
      }
    }
    return result;
  }

  /** Get all entity IDs */
  allEntities(): EntityId[] {
    return [...this.entities.keys()];
  }

  entityExists(id: EntityId): boolean {
    return this.entities.has(id);
  }

  addSystem(system: System): void {
    this.systems.push(system);
  }

  update(dt: number): void {
    for (const system of this.systems) {
      system.update(this, dt);
    }
  }

  clear(): void {
    this.entities.clear();
    this.nextId = 1;
  }
}

export interface System {
  update(world: World, dt: number): void;
}
