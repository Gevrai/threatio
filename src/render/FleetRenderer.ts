/**
 * THREATIO — Fleet & Supply Line Rendering
 */
import { Container, Graphics, TextStyle, Text } from 'pixi.js';
import type { GameRenderer } from './GameRenderer';
import type { GameSnapshot, FleetSnapshot } from '@/systems/GameStateManager';
import type { MapDefinition, MapPlanetDef } from '@/maps';
import { parseColor } from './PlanetRenderer';

export class FleetRenderer {
  private renderer: GameRenderer;
  private fleetGraphics = new Map<number, Container>();
  private supplyGraphics: Graphics | null = null;
  private mapDef: MapDefinition | null = null;
  private planetPositions = new Map<number, { x: number; y: number }>();
  private entityToMapId = new Map<number, number>();

  constructor(renderer: GameRenderer) {
    this.renderer = renderer;
  }

  setMap(mapDef: MapDefinition): void {
    this.mapDef = mapDef;
    for (const p of mapDef.planets) {
      this.planetPositions.set(p.id, { x: p.x, y: p.y });
    }
  }

  setEntityMapping(entityToMapId: Map<number, number>): void {
    this.entityToMapId = entityToMapId;
  }

  private getPosition(entityId: number): { x: number; y: number } | undefined {
    const mapId = this.entityToMapId.get(entityId);
    if (mapId !== undefined) return this.planetPositions.get(mapId);
    return this.planetPositions.get(entityId);
  }

  update(snapshot: GameSnapshot, playerColors: Map<number, string>, time: number): void {
    this.renderSupplyLines(snapshot, playerColors);
    this.renderFleets(snapshot, playerColors, time);
  }

  private renderSupplyLines(snapshot: GameSnapshot, playerColors: Map<number, string>): void {
    if (this.supplyGraphics) {
      this.supplyGraphics.parent?.removeChild(this.supplyGraphics);
    }

    this.supplyGraphics = new Graphics();

    if (!this.mapDef) return;

    // Draw connections between adjacent planets
    const drawnPairs = new Set<string>();

    for (const pDef of this.mapDef.planets) {
      const pos1 = this.planetPositions.get(pDef.id);
      if (!pos1) continue;

      for (const adjId of pDef.adjacentIds) {
        const pairKey = [Math.min(pDef.id, adjId), Math.max(pDef.id, adjId)].join('-');
        if (drawnPairs.has(pairKey)) continue;
        drawnPairs.add(pairKey);

        const pos2 = this.planetPositions.get(adjId);
        if (!pos2) continue;

        // Find entity IDs from map IDs
        const entity1 = this.findEntityForMapId(pDef.id, snapshot);
        const entity2 = this.findEntityForMapId(adjId, snapshot);

        const snap1 = entity1 !== undefined ? snapshot.planets.find(p => p.entityId === entity1) : undefined;
        const snap2 = entity2 !== undefined ? snapshot.planets.find(p => p.entityId === entity2) : undefined;

        const sameOwner = snap1?.ownerId !== null && snap2?.ownerId !== null &&
                          snap1?.ownerId === snap2?.ownerId && snap1?.ownerId !== undefined;

        let lineColor = 0x222233;
        let lineAlpha = 0.2;
        let lineWidth = 1;

        if (sameOwner && snap1?.ownerId !== null) {
          const ownerColorStr = playerColors.get(snap1!.ownerId!);
          lineColor = ownerColorStr ? parseColor(ownerColorStr) : 0x4488ff;
          lineAlpha = 0.4;
          lineWidth = 2;

          // Supply thread glow
          if (snap1?.supplyStatus === 1.0 && snap2?.supplyStatus === 1.0) {
            lineAlpha = 0.6;
          }
        }

        this.supplyGraphics.moveTo(pos1.x, pos1.y);
        this.supplyGraphics.lineTo(pos2.x, pos2.y);
        this.supplyGraphics.stroke({ width: lineWidth, color: lineColor, alpha: lineAlpha });
      }
    }

    this.renderer.supplyLineLayer.addChild(this.supplyGraphics);
  }

  private findEntityForMapId(mapId: number, snapshot: GameSnapshot): number | undefined {
    for (const [entityId, mId] of this.entityToMapId) {
      if (mId === mapId) return entityId;
    }
    return undefined;
  }

  private renderFleets(snapshot: GameSnapshot, playerColors: Map<number, string>, time: number): void {
    const activeFleetIds = new Set(snapshot.fleets.map(f => f.entityId));

    // Remove stale fleet graphics
    for (const [id, container] of this.fleetGraphics) {
      if (!activeFleetIds.has(id)) {
        container.parent?.removeChild(container);
        this.fleetGraphics.delete(id);
      }
    }

    for (const fleet of snapshot.fleets) {
      this.renderFleet(fleet, playerColors, time);
    }
  }

  private renderFleet(fleet: FleetSnapshot, playerColors: Map<number, string>, time: number): void {
    const srcPos = this.getPosition(fleet.sourcePlanetId);
    const tgtPos = this.getPosition(fleet.targetPlanetId);
    if (!srcPos || !tgtPos) return;

    let container = this.fleetGraphics.get(fleet.entityId);
    if (!container) {
      container = new Container();
      this.renderer.fleetLayer.addChild(container);
      this.fleetGraphics.set(fleet.entityId, container);
    }

    container.removeChildren();

    // Interpolate position
    const x = srcPos.x + (tgtPos.x - srcPos.x) * fleet.progress;
    const y = srcPos.y + (tgtPos.y - srcPos.y) * fleet.progress;
    container.x = x;
    container.y = y;

    const color = parseColor(playerColors.get(fleet.ownerId) ?? '#ffffff');

    // Fleet dot with pulse
    const dot = new Graphics();
    const pulse = 1 + 0.15 * Math.sin(time * 6);
    dot.circle(0, 0, 5 * pulse);
    dot.fill(color);
    dot.circle(0, 0, 7 * pulse);
    dot.fill({ color, alpha: 0.3 });
    container.addChild(dot);

    // Army count
    const style = new TextStyle({
      fontFamily: 'Rajdhani, sans-serif',
      fontSize: 10,
      fontWeight: '700',
      fill: 0xffffff,
    });
    const countText = new Text({ text: `${fleet.armies}`, style });
    countText.anchor.set(0.5);
    countText.y = -12;
    container.addChild(countText);
  }

  /** Draw attack preview line from source to target */
  drawAttackPreview(sourcePos: { x: number; y: number }, targetPos: { x: number; y: number }, color: number): void {
    const preview = new Graphics();
    preview.moveTo(sourcePos.x, sourcePos.y);
    preview.lineTo(targetPos.x, targetPos.y);
    preview.stroke({ width: 2, color, alpha: 0.6 });

    // Arrowhead
    const angle = Math.atan2(targetPos.y - sourcePos.y, targetPos.x - sourcePos.x);
    const arrowLen = 12;
    preview.moveTo(targetPos.x, targetPos.y);
    preview.lineTo(
      targetPos.x - arrowLen * Math.cos(angle - 0.3),
      targetPos.y - arrowLen * Math.sin(angle - 0.3)
    );
    preview.moveTo(targetPos.x, targetPos.y);
    preview.lineTo(
      targetPos.x - arrowLen * Math.cos(angle + 0.3),
      targetPos.y - arrowLen * Math.sin(angle + 0.3)
    );
    preview.stroke({ width: 2, color, alpha: 0.6 });

    preview.label = 'attack-preview';
    this.renderer.effectLayer.addChild(preview);
  }

  clearAttackPreview(): void {
    const toRemove = this.renderer.effectLayer.children.filter(c => c.label === 'attack-preview');
    for (const c of toRemove) {
      this.renderer.effectLayer.removeChild(c);
    }
  }
}
