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

  /** Look up sector state by sector ID (used by other systems via planet.sectorId) */
  getSectorStateByPlanetSectorId(sectorId: string): SectorState | undefined {
    return this.sectorStates.get(sectorId);
  }

  /** Get the definition for a sector */
  getSectorDef(sectorId: string): SectorDefinition | undefined {
    return this.sectors.find(s => s.id === sectorId);
  }

  /** Check if a player has full control of a sector with a specific bonus */
  hasBonus(sectorId: string, playerId: number, bonusType: SectorBonusType): boolean {
    const state = this.sectorStates.get(sectorId);
    if (!state?.isFullControl || state.controlledBy !== playerId) return false;
    const def = this.sectors.find(s => s.id === sectorId);
    return def?.bonusType === bonusType;
  }

  /** Get all sector IDs containing a planet with given sectorId where the player has full control of the given bonus type */
  playerHasSectorBonus(sectorId: string | null, playerId: number, bonusType: SectorBonusType): boolean {
    if (!sectorId) return false;
    return this.hasBonus(sectorId, playerId, bonusType);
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
