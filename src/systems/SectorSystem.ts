/**
 * THREATIO — Sector Control & Bonus System
 * Tracks full-sector control and applies/removes bonuses.
 */
import { World, System, EntityId } from '@/ecs';
import { OwnershipComponent, PlanetComponent } from '@/components';

export enum SectorBonusType {
  Industrial = 'Industrial',
  Transit = 'Transit',
  Bulwark = 'Bulwark',
  DeepLogistics = 'DeepLogistics',
}

export interface SectorDefinition {
  id: string;
  name: string;
  bonusType: SectorBonusType;
  planetIds: EntityId[];
}

export interface SectorState {
  sectorId: string;
  controlledBy: number | null; // playerId or null
  isFullControl: boolean;
}

export class SectorSystem implements System {
  private sectors: SectorDefinition[] = [];
  private sectorStates = new Map<string, SectorState>();

  setSectors(sectors: SectorDefinition[]): void {
    this.sectors = sectors;
    for (const s of sectors) {
      this.sectorStates.set(s.id, {
        sectorId: s.id,
        controlledBy: null,
        isFullControl: false,
      });
    }
  }

  getSectorState(sectorId: string): SectorState | undefined {
    return this.sectorStates.get(sectorId);
  }

  getAllSectorStates(): SectorState[] {
    return [...this.sectorStates.values()];
  }

  update(world: World, _dt: number): void {
    for (const sector of this.sectors) {
      const state = this.sectorStates.get(sector.id)!;
      let controlPlayer: number | null = null;
      let fullControl = true;

      for (const planetId of sector.planetIds) {
        if (!world.entityExists(planetId)) {
          fullControl = false;
          break;
        }
        const owner = world.getComponent<OwnershipComponent>(planetId, 'Ownership');
        if (!owner || owner.playerId === null) {
          fullControl = false;
          break;
        }
        if (controlPlayer === null) {
          controlPlayer = owner.playerId;
        } else if (owner.playerId !== controlPlayer) {
          fullControl = false;
          break;
        }
      }

      state.isFullControl = fullControl;
      state.controlledBy = fullControl ? controlPlayer : null;
    }
  }
}
