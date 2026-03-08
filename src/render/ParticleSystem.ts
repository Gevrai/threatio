/**
 * THREATIO — Particle Effects & Animations
 * Combat, capture, BLITZ, elimination particles. Budget: ≤200 on screen.
 */
import { Container, Graphics } from 'pixi.js';
import type { GameRenderer } from './GameRenderer';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: number;
  alpha: number;
}

export class ParticleSystem {
  private renderer: GameRenderer;
  private particles: Particle[] = [];
  private graphics: Graphics;
  private maxParticles = 200;

  constructor(renderer: GameRenderer) {
    this.renderer = renderer;
    this.graphics = new Graphics();
    renderer.effectLayer.addChild(this.graphics);
  }

  /** Emit capture burst at position */
  emitCapture(x: number, y: number, color: number): void {
    this.emitBurst(x, y, color, 15, 3, 40);
  }

  /** Emit combat sparks */
  emitCombat(x: number, y: number): void {
    this.emitBurst(x, y, 0xff6644, 10, 2, 30);
  }

  /** Emit BLITZ activation */
  emitBlitz(x: number, y: number): void {
    this.emitBurst(x, y, 0xffaa00, 25, 4, 60);
  }

  /** Emit elimination explosion */
  emitElimination(x: number, y: number, color: number): void {
    this.emitBurst(x, y, color, 30, 5, 50);
    this.emitBurst(x, y, 0xff2200, 20, 3, 40);
  }

  /** Emit supply cut flash */
  emitSupplyCut(x: number, y: number): void {
    this.emitBurst(x, y, 0xff4444, 8, 2, 25);
  }

  private emitBurst(x: number, y: number, color: number, count: number, size: number, speed: number): void {
    const available = this.maxParticles - this.particles.length;
    const toEmit = Math.min(count, available);

    for (let i = 0; i < toEmit; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = Math.random() * speed + speed * 0.3;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life: 1.0,
        maxLife: 0.5 + Math.random() * 0.5,
        size: size * (0.5 + Math.random() * 0.5),
        color,
        alpha: 1.0,
      });
    }
  }

  update(dt: number): void {
    this.graphics.clear();

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt / p.maxLife;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.96;
      p.vy *= 0.96;
      p.alpha = Math.max(0, p.life);

      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      this.graphics.circle(p.x, p.y, p.size * p.alpha);
      this.graphics.fill({ color: p.color, alpha: p.alpha * 0.8 });
    }
  }

  get activeCount(): number {
    return this.particles.length;
  }
}
