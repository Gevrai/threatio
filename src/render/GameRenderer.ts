/**
 * THREATIO — PixiJS Renderer
 * Main renderer with camera, scene graph, and 60fps visual interpolation.
 */
import { Application, Container, Graphics, Text, TextStyle, FederatedPointerEvent } from 'pixi.js';

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export class GameRenderer {
  app: Application;
  gameContainer: Container;
  bgLayer: Container;
  supplyLineLayer: Container;
  planetLayer: Container;
  fleetLayer: Container;
  effectLayer: Container;
  uiLayer: Container;

  camera: CameraState = { x: 0, y: 0, zoom: 1.0 };
  private isDragging = false;
  private dragStart = { x: 0, y: 0 };
  private cameraStart = { x: 0, y: 0 };
  private targetWidth = 0;
  private targetHeight = 0;

  constructor() {
    this.app = new Application();
    this.gameContainer = new Container();
    this.bgLayer = new Container();
    this.supplyLineLayer = new Container();
    this.planetLayer = new Container();
    this.fleetLayer = new Container();
    this.effectLayer = new Container();
    this.uiLayer = new Container();
  }

  async init(container: HTMLElement): Promise<void> {
    this.targetWidth = container.clientWidth || window.innerWidth;
    this.targetHeight = container.clientHeight || window.innerHeight;

    await this.app.init({
      width: this.targetWidth,
      height: this.targetHeight,
      backgroundColor: 0x06060f,
      antialias: true,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
    });

    container.appendChild(this.app.canvas);

    // Scene graph layers
    this.gameContainer.addChild(this.bgLayer);
    this.gameContainer.addChild(this.supplyLineLayer);
    this.gameContainer.addChild(this.planetLayer);
    this.gameContainer.addChild(this.fleetLayer);
    this.gameContainer.addChild(this.effectLayer);
    this.app.stage.addChild(this.gameContainer);
    this.app.stage.addChild(this.uiLayer);

    this.drawBackground();
    this.setupCameraControls();

    // Resize handling
    window.addEventListener('resize', () => this.handleResize(container));
  }

  private handleResize(container: HTMLElement): void {
    this.targetWidth = container.clientWidth || window.innerWidth;
    this.targetHeight = container.clientHeight || window.innerHeight;
    this.app.renderer.resize(this.targetWidth, this.targetHeight);
    this.drawBackground();
  }

  private drawBackground(): void {
    this.bgLayer.removeChildren();
    const bg = new Graphics();

    // Deep space gradient
    bg.rect(0, 0, 2400, 1600);
    bg.fill(0x06060f);

    // Stars
    for (let i = 0; i < 300; i++) {
      const x = Math.random() * 2400;
      const y = Math.random() * 1600;
      const size = Math.random() * 1.5 + 0.3;
      const alpha = Math.random() * 0.6 + 0.2;
      bg.circle(x, y, size);
      bg.fill({ color: 0xffffff, alpha });
    }

    // Nebula hints
    for (let i = 0; i < 5; i++) {
      const x = Math.random() * 2400;
      const y = Math.random() * 1600;
      bg.circle(x, y, 80 + Math.random() * 120);
      bg.fill({ color: [0x1a0033, 0x001a33, 0x0d1a33][i % 3], alpha: 0.15 });
    }

    this.bgLayer.addChild(bg);
  }

  private setupCameraControls(): void {
    const stage = this.app.stage;
    stage.eventMode = 'static';
    stage.hitArea = { contains: () => true };

    let pointerDown = false;
    let pointerId: number | null = null;

    stage.on('pointerdown', (e: FederatedPointerEvent) => {
      // Only start camera drag if not on a planet
      if ((e.target as Container)?.label === 'planet') return;
      pointerDown = true;
      pointerId = e.pointerId;
      this.dragStart = { x: e.globalX, y: e.globalY };
      this.cameraStart = { x: this.camera.x, y: this.camera.y };
    });

    stage.on('pointermove', (e: FederatedPointerEvent) => {
      if (!pointerDown || e.pointerId !== pointerId) return;
      const dx = e.globalX - this.dragStart.x;
      const dy = e.globalY - this.dragStart.y;
      this.camera.x = this.cameraStart.x + dx;
      this.camera.y = this.cameraStart.y + dy;
      this.updateCameraTransform();
    });

    stage.on('pointerup', () => { pointerDown = false; pointerId = null; });
    stage.on('pointerupoutside', () => { pointerDown = false; pointerId = null; });

    // Zoom with wheel
    this.app.canvas.addEventListener('wheel', (e: WheelEvent) => {
      e.preventDefault();
      const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
      this.camera.zoom = Math.max(0.3, Math.min(3.0, this.camera.zoom * zoomFactor));
      this.updateCameraTransform();
    }, { passive: false });
  }

  updateCameraTransform(): void {
    this.gameContainer.x = this.camera.x;
    this.gameContainer.y = this.camera.y;
    this.gameContainer.scale.set(this.camera.zoom);
  }

  /** Center camera on map */
  centerOnMap(mapWidth: number, mapHeight: number): void {
    this.camera.x = (this.targetWidth - mapWidth * this.camera.zoom) / 2;
    this.camera.y = (this.targetHeight - mapHeight * this.camera.zoom) / 2;
    this.updateCameraTransform();
  }

  destroy(): void {
    this.app.destroy(true);
  }
}
