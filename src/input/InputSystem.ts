/**
 * THREATIO — Touch/Mouse Gesture Input System
 * Tap-hold-drag to send armies, camera pan/zoom, pip activation.
 */
import type { GameRenderer } from '@/render/GameRenderer';
import type { FleetRenderer } from '@/render/FleetRenderer';
import type { Container, FederatedPointerEvent } from 'pixi.js';
import type { MapDefinition, MapPlanetDef } from '@/maps';
import type { GameSnapshot } from '@/systems/GameStateManager';
import { QUICK_FLICK_PERCENT } from '@/config';

export interface InputEvent {
  type: 'fleet_order' | 'blitz_activate' | 'order_activate';
  sourcePlanetId?: number;
  targetPlanetId?: number;
  armyPercent?: number;
  orderType?: string;
}

export type InputHandler = (event: InputEvent) => void;

export class InputSystem {
  private renderer: GameRenderer;
  private fleetRenderer: FleetRenderer;
  private mapDef: MapDefinition | null = null;
  private entityToMapId = new Map<number, number>();
  private mapIdToEntity = new Map<number, number>();
  private handler: InputHandler | null = null;
  private localPlayerId = 1;
  private snapshot: GameSnapshot | null = null;

  // Drag state
  private dragSource: number | null = null; // entityId
  private dragSourceMapDef: MapPlanetDef | null = null;
  private isDragging = false;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  private dragStartPos = { x: 0, y: 0 };
  private currentPointerPos = { x: 0, y: 0 };

  // Order target selection mode
  private _targetSelectMode = false;
  private _targetSelectOrderType: string | null = null;

  constructor(renderer: GameRenderer, fleetRenderer: FleetRenderer) {
    this.renderer = renderer;
    this.fleetRenderer = fleetRenderer;
  }

  setLocalPlayerId(id: number): void {
    this.localPlayerId = id;
  }

  setHandler(handler: InputHandler): void {
    this.handler = handler;
  }

  setMap(mapDef: MapDefinition, entityToMapId: Map<number, number>): void {
    this.mapDef = mapDef;
    this.entityToMapId = entityToMapId;
    this.mapIdToEntity.clear();
    for (const [eId, mId] of entityToMapId) {
      this.mapIdToEntity.set(mId, eId);
    }
  }

  updateSnapshot(snapshot: GameSnapshot): void {
    this.snapshot = snapshot;
  }

  /** Set up event listeners on planet containers */
  setupPlanetListeners(planetContainers: Map<number, Container>): void {
    for (const [entityId, container] of planetContainers) {
      container.eventMode = 'static';
      container.cursor = 'pointer';

      container.on('pointerdown', (e: FederatedPointerEvent) => {
        // If in target selection mode, select this planet as target
        if (this._targetSelectMode) {
          e.stopPropagation();
          this.handler?.({
            type: 'order_activate',
            targetPlanetId: entityId,
            orderType: this._targetSelectOrderType ?? undefined,
          });
          this.cancelTargetSelect();
          return;
        }

        e.stopPropagation();
        this.onPlanetDown(entityId, e);
      });
    }

    // Global pointer move and up
    const stage = this.renderer.app.stage;
    stage.eventMode = 'static';

    stage.on('pointermove', (e: FederatedPointerEvent) => {
      this.onPointerMove(e);
    });

    stage.on('pointerup', (e: FederatedPointerEvent) => {
      this.onPointerUp(e);
    });

    stage.on('pointerupoutside', () => {
      this.cancelDrag();
    });
  }

  /** Enter target selection mode for targeted orders */
  enterTargetSelectMode(orderType: string): void {
    this._targetSelectMode = true;
    this._targetSelectOrderType = orderType;
  }

  /** Cancel target selection */
  cancelTargetSelect(): void {
    this._targetSelectMode = false;
    this._targetSelectOrderType = null;
  }

  get isTargetSelectMode(): boolean {
    return this._targetSelectMode;
  }

  private onPlanetDown(entityId: number, e: FederatedPointerEvent): void {
    if (!this.snapshot) return;

    // Check if this planet is owned by local player
    const planetSnap = this.snapshot.planets.find(p => p.entityId === entityId);
    if (!planetSnap || planetSnap.ownerId !== this.localPlayerId) return;
    if (planetSnap.armies <= 1) return;

    this.dragStartPos = { x: e.globalX, y: e.globalY };
    this.currentPointerPos = { ...this.dragStartPos };
    this.dragSource = entityId;

    const mapId = this.entityToMapId.get(entityId);
    this.dragSourceMapDef = mapId !== undefined ?
      this.mapDef?.planets.find(p => p.id === mapId) ?? null : null;

    // Start hold timer (150ms before drag becomes active)
    this.holdTimer = setTimeout(() => {
      this.isDragging = true;
    }, 150);
  }

  private onPointerMove(e: FederatedPointerEvent): void {
    this.currentPointerPos = { x: e.globalX, y: e.globalY };

    if (this.isDragging && this.dragSource !== null && this.dragSourceMapDef) {
      // Show attack preview to nearest adjacent planet
      const targetDef = this.findNearestTarget(e.globalX, e.globalY);
      this.fleetRenderer.clearAttackPreview();
      if (targetDef) {
        const color = 0x4488ff; // TODO: use player color
        this.fleetRenderer.drawAttackPreview(
          { x: this.dragSourceMapDef.x, y: this.dragSourceMapDef.y },
          { x: targetDef.x, y: targetDef.y },
          color
        );
      }
    }
  }

  private onPointerUp(e: FederatedPointerEvent): void {
    if (this.holdTimer) {
      clearTimeout(this.holdTimer);
      this.holdTimer = null;
    }

    if (this.isDragging && this.dragSource !== null) {
      const targetDef = this.findNearestTarget(e.globalX, e.globalY);
      if (targetDef) {
        const targetEntityId = this.mapIdToEntity.get(targetDef.id);
        if (targetEntityId !== undefined) {
          // Calculate army percent based on drag distance
          const dx = e.globalX - this.dragStartPos.x;
          const dy = e.globalY - this.dragStartPos.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const maxDist = 200;
          const armyPercent = Math.min(1.0, Math.max(QUICK_FLICK_PERCENT, dist / maxDist));

          this.handler?.({
            type: 'fleet_order',
            sourcePlanetId: this.dragSource,
            targetPlanetId: targetEntityId,
            armyPercent,
          });
        }
      }
    } else if (this.dragSource !== null) {
      // Quick tap — could be supply highlight
    }

    this.cancelDrag();
  }

  private cancelDrag(): void {
    if (this.holdTimer) {
      clearTimeout(this.holdTimer);
      this.holdTimer = null;
    }
    this.isDragging = false;
    this.dragSource = null;
    this.dragSourceMapDef = null;
    this.fleetRenderer.clearAttackPreview();
  }

  private findNearestTarget(screenX: number, screenY: number): MapPlanetDef | null {
    if (!this.mapDef || !this.dragSourceMapDef) return null;

    // Convert screen coords to game coords
    const cam = this.renderer.camera;
    const gameX = (screenX - cam.x) / cam.zoom;
    const gameY = (screenY - cam.y) / cam.zoom;

    // Find nearest adjacent planet
    let nearest: MapPlanetDef | null = null;
    let nearestDist = Infinity;

    for (const adjId of this.dragSourceMapDef.adjacentIds) {
      const adjDef = this.mapDef.planets.find(p => p.id === adjId);
      if (!adjDef) continue;

      const dx = gameX - adjDef.x;
      const dy = gameY - adjDef.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < nearestDist && dist < 100) { // within 100px
        nearest = adjDef;
        nearestDist = dist;
      }
    }

    return nearest;
  }

  /** Handle BLITZ pip activation (called from UI) */
  activateBlitz(): void {
    this.handler?.({ type: 'blitz_activate' });
  }

  /** Handle Order pip activation (called from UI) */
  activateOrder(): void {
    this.handler?.({ type: 'order_activate' });
  }

  destroy(): void {
    this.cancelDrag();
  }
}
