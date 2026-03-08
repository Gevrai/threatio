/**
 * THREATIO — Planet Visual Rendering
 * Renders planets with ownership colors, army counts, type indicators, siege rings.
 */
import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { GameRenderer } from './GameRenderer';
import type { GameSnapshot, PlanetSnapshot } from '@/systems/GameStateManager';
import type { MapDefinition, MapPlanetDef } from '@/maps';
import { PlanetType, SiegeState, SIEGE_DURATION_TICKS, LAST_STAND_DURATION_TICKS } from '@/config';

const NEUTRAL_COLOR = 0x555577;
const PLANET_TYPE_COLORS: Record<PlanetType, number> = {
  [PlanetType.Normal]: 0x888899,
  [PlanetType.Capital]: 0xffdd44,
  [PlanetType.ForgeWorld]: 0xff8844,
  [PlanetType.AgriWorld]: 0x44cc66,
  [PlanetType.GasGiant]: 0x88aaee,
  [PlanetType.AsteroidBelt]: 0xaa8866,
  [PlanetType.OceanWorld]: 0x4488cc,
  [PlanetType.CommandRelay]: 0xcc66ff,
};

const TYPE_ICONS: Record<PlanetType, string> = {
  [PlanetType.Normal]: '',
  [PlanetType.Capital]: '♛',
  [PlanetType.ForgeWorld]: '⚒',
  [PlanetType.AgriWorld]: '🌿',
  [PlanetType.GasGiant]: '◎',
  [PlanetType.AsteroidBelt]: '◆',
  [PlanetType.OceanWorld]: '〰',
  [PlanetType.CommandRelay]: '⚡',
};

export function parseColor(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

export class PlanetRenderer {
  private renderer: GameRenderer;
  private planetGraphics = new Map<number, Container>();
  private mapDef: MapDefinition | null = null;
  private planetDefMap = new Map<number, MapPlanetDef>();

  constructor(renderer: GameRenderer) {
    this.renderer = renderer;
  }

  setMap(mapDef: MapDefinition): void {
    this.mapDef = mapDef;
    this.planetDefMap.clear();
    for (const p of mapDef.planets) {
      this.planetDefMap.set(p.id, p);
    }
  }

  update(snapshot: GameSnapshot, playerColors: Map<number, string>, time: number): void {
    if (!this.mapDef) return;

    // Remove stale planets
    const activeIds = new Set(snapshot.planets.map(p => p.entityId));
    for (const [id, container] of this.planetGraphics) {
      if (!activeIds.has(id)) {
        container.parent?.removeChild(container);
        this.planetGraphics.delete(id);
      }
    }

    for (const planetSnap of snapshot.planets) {
      this.renderPlanet(planetSnap, playerColors, time);
    }
  }

  private renderPlanet(snap: PlanetSnapshot, playerColors: Map<number, string>, time: number): void {
    // Find map definition for this planet to get position & type
    const pDef = this.findPlanetDef(snap.entityId);
    if (!pDef) return;

    let container = this.planetGraphics.get(snap.entityId);
    if (!container) {
      container = new Container();
      container.label = 'planet';
      container.eventMode = 'static';
      container.cursor = 'pointer';
      container.x = pDef.x;
      container.y = pDef.y;
      this.renderer.planetLayer.addChild(container);
      this.planetGraphics.set(snap.entityId, container);
    }

    // Clear and redraw
    container.removeChildren();

    const radius = pDef.radius;
    const ownerColor = snap.ownerId !== null ? parseColor(playerColors.get(snap.ownerId) ?? '#555577') : NEUTRAL_COLOR;
    const typeColor = PLANET_TYPE_COLORS[pDef.type];

    // Glow effect
    const glow = new Graphics();
    glow.circle(0, 0, radius + 8);
    glow.fill({ color: ownerColor, alpha: 0.15 + 0.05 * Math.sin(time * 2) });
    container.addChild(glow);

    // Outer ring (type indicator)
    const ring = new Graphics();
    ring.circle(0, 0, radius + 2);
    ring.stroke({ width: 2, color: typeColor, alpha: 0.6 });
    container.addChild(ring);

    // Planet body
    const body = new Graphics();
    body.circle(0, 0, radius);
    body.fill(ownerColor);
    container.addChild(body);

    // Inner detail
    const inner = new Graphics();
    inner.circle(-radius * 0.2, -radius * 0.2, radius * 0.3);
    inner.fill({ color: 0xffffff, alpha: 0.1 });
    container.addChild(inner);

    // Supply indicator (small dot)
    if (snap.ownerId !== null) {
      const supplyDot = new Graphics();
      const supplyColor = snap.supplyStatus >= 1.0 ? 0x44ff88 :
                         snap.supplyStatus >= 0.5 ? 0xffcc44 : 0xff4444;
      supplyDot.circle(radius - 4, -radius + 4, 3);
      supplyDot.fill(supplyColor);
      container.addChild(supplyDot);
    }

    // Army count text
    if (snap.armies > 0 || snap.ownerId !== null) {
      const countStyle = new TextStyle({
        fontFamily: 'Rajdhani, sans-serif',
        fontSize: Math.max(12, radius * 0.7),
        fontWeight: '700',
        fill: 0xffffff,
        dropShadow: {
          color: 0x000000,
          blur: 2,
          distance: 1,
        },
      });
      const countText = new Text({ text: `${snap.armies}`, style: countStyle });
      countText.anchor.set(0.5);
      countText.y = 1;
      container.addChild(countText);
    }

    // Type icon (small, below planet)
    const icon = TYPE_ICONS[pDef.type];
    if (icon) {
      const iconStyle = new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: 10,
        fill: typeColor,
      });
      const iconText = new Text({ text: icon, style: iconStyle });
      iconText.anchor.set(0.5);
      iconText.y = radius + 10;
      container.addChild(iconText);
    }

    // Planet name (subtle, above)
    const nameStyle = new TextStyle({
      fontFamily: 'Rajdhani, sans-serif',
      fontSize: 9,
      fill: 0xaaaacc,
      letterSpacing: 1,
    });
    const nameText = new Text({ text: pDef.name, style: nameStyle });
    nameText.anchor.set(0.5);
    nameText.y = -(radius + 12);
    container.addChild(nameText);

    // Siege ring
    if (snap.siegeState === SiegeState.SIEGED || snap.siegeState === SiegeState.LAST_STAND) {
      this.drawSiegeRing(container, radius, snap, playerColors, time);
    }

    // Command Relay hex border
    if (pDef.type === PlanetType.CommandRelay) {
      const hex = new Graphics();
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 6;
        const hx = Math.cos(angle) * (radius + 6);
        const hy = Math.sin(angle) * (radius + 6);
        if (i === 0) hex.moveTo(hx, hy);
        else hex.lineTo(hx, hy);
      }
      hex.closePath();
      hex.stroke({ width: 2, color: 0xcc66ff, alpha: 0.5 + 0.2 * Math.sin(time * 3) });
      container.addChild(hex);
    }
  }

  private drawSiegeRing(container: Container, radius: number, snap: PlanetSnapshot, playerColors: Map<number, string>, time: number): void {
    const ring = new Graphics();
    const isLastStand = snap.siegeState === SiegeState.LAST_STAND;

    const total = isLastStand ? LAST_STAND_DURATION_TICKS : SIEGE_DURATION_TICKS;
    const elapsed = isLastStand ? snap.lastStandTicks : snap.siegeTicks;
    const progress = Math.min(1, elapsed / total);

    const attackerColor = snap.siegeAttackerId !== null ?
      parseColor(playerColors.get(snap.siegeAttackerId) ?? '#ff4444') : 0xff4444;

    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + progress * Math.PI * 2;

    ring.arc(0, 0, radius + 5, startAngle, endAngle);
    ring.stroke({
      width: isLastStand ? 4 : 3,
      color: isLastStand ? 0xff2200 : attackerColor,
      alpha: 0.8 + 0.2 * Math.sin(time * (isLastStand ? 8 : 4)),
    });

    if (isLastStand) {
      // White-hot inner edge
      ring.arc(0, 0, radius + 3, startAngle, endAngle);
      ring.stroke({ width: 1.5, color: 0xffffff, alpha: 0.9 });
    }

    container.addChild(ring);
  }

  getContainer(entityId: number): Container | undefined {
    return this.planetGraphics.get(entityId);
  }

  private _entityToMapId = new Map<number, number>();

  /** Set the entity-to-mapId mapping */
  setEntityMapping(entityToMapId: Map<number, number>): void {
    this._entityToMapId = entityToMapId;
  }

  private findPlanetDef(entityId: number): MapPlanetDef | undefined {
    const mapId = this._entityToMapId.get(entityId);
    if (mapId !== undefined) return this.planetDefMap.get(mapId);
    return this.planetDefMap.get(entityId);
  }
}
