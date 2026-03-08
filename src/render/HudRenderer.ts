/**
 * THREATIO — HUD Overlay Rendering
 * Top bar, pip slots, siege alerts, Crown Bar.
 */
import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { GameRenderer } from './GameRenderer';
import type { GameSnapshot, PlayerSnapshot } from '@/systems/GameStateManager';
import { BLITZ_LOCKOUT_TICKS, SIEGE_DURATION_TICKS, LAST_STAND_DURATION_TICKS, SiegeState } from '@/config';
import { parseColor } from './PlanetRenderer';

export class HudRenderer {
  private renderer: GameRenderer;
  private topBar: Container;
  private pips: Container;
  private alerts: Container;
  private localPlayerId = 1;
  private onPipClick: ((label: string) => void) | null = null;

  constructor(renderer: GameRenderer) {
    this.renderer = renderer;
    this.topBar = new Container();
    this.pips = new Container();
    this.alerts = new Container();
  }

  setLocalPlayerId(id: number): void {
    this.localPlayerId = id;
  }

  /** Set callback for pip clicks */
  setOnPipClick(handler: (label: string) => void): void {
    this.onPipClick = handler;
  }

  update(snapshot: GameSnapshot, time: number): void {
    this.renderer.uiLayer.removeChildren();
    this.topBar.removeChildren();
    this.pips.removeChildren();
    this.alerts.removeChildren();

    this.renderTopBar(snapshot);
    this.renderCrownBar(snapshot, time);
    this.renderPips(snapshot, time);
    this.renderSiegeAlerts(snapshot, time);

    this.renderer.uiLayer.addChild(this.topBar);
    this.renderer.uiLayer.addChild(this.pips);
    this.renderer.uiLayer.addChild(this.alerts);
  }

  private renderTopBar(snapshot: GameSnapshot): void {
    const localPlayer = snapshot.players.find(p => p.playerId === this.localPlayerId);
    if (!localPlayer) return;

    // Background bar
    const bg = new Graphics();
    bg.roundRect(8, 8, 320, 44, 8);
    bg.fill({ color: 0x0a0a1a, alpha: 0.85 });
    bg.stroke({ width: 1, color: 0x334466, alpha: 0.5 });
    this.topBar.addChild(bg);

    const statsStyle = new TextStyle({
      fontFamily: 'Orbitron, Rajdhani, sans-serif',
      fontSize: 14,
      fontWeight: '700',
      fill: 0xeeeeff,
    });

    // Planet count
    const planetText = new Text({
      text: `⬡ ${localPlayer.territoryCount}`,
      style: statsStyle,
    });
    planetText.x = 20;
    planetText.y = 18;
    this.topBar.addChild(planetText);

    // Army count
    const armyStyle = new TextStyle({
      fontFamily: 'Orbitron, Rajdhani, sans-serif',
      fontSize: 14,
      fontWeight: '700',
      fill: 0xaaccff,
    });
    const armyText = new Text({
      text: `⚔ ${localPlayer.totalArmies}`,
      style: armyStyle,
    });
    armyText.x = 90;
    armyText.y = 18;
    this.topBar.addChild(armyText);

    // Tick counter
    const tickStyle = new TextStyle({
      fontFamily: 'Rajdhani, sans-serif',
      fontSize: 11,
      fill: 0x667788,
    });
    const tickText = new Text({
      text: `T:${snapshot.tick}`,
      style: tickStyle,
    });
    tickText.x = 180;
    tickText.y = 20;
    this.topBar.addChild(tickText);
  }

  private renderCrownBar(snapshot: GameSnapshot, time: number): void {
    const width = this.renderer.app.screen.width;
    const bg = new Graphics();
    bg.roundRect(width - 260, 8, 250, 44, 8);
    bg.fill({ color: 0x0a0a1a, alpha: 0.85 });
    bg.stroke({ width: 1, color: 0x334466, alpha: 0.5 });
    this.topBar.addChild(bg);

    let xOffset = width - 250;
    const sortedPlayers = [...snapshot.players].sort((a, b) => b.territoryCount - a.territoryCount);
    const totalPlanets = snapshot.planets.length;

    for (const player of sortedPlayers) {
      const color = parseColor(player.color);
      const isLocal = player.playerId === this.localPlayerId;

      // Crown icon
      const crownStyle = new TextStyle({
        fontFamily: 'sans-serif',
        fontSize: player.eliminated ? 12 : 16,
        fill: player.eliminated ? 0x555555 : color,
      });
      const crown = new Text({
        text: player.eliminated ? '💀' : '♛',
        style: crownStyle,
      });
      crown.x = xOffset;
      crown.y = 12;
      this.topBar.addChild(crown);

      // Territory percentage
      const pct = totalPlanets > 0 ? Math.round((player.territoryCount / totalPlanets) * 100) : 0;
      const pctStyle = new TextStyle({
        fontFamily: 'Rajdhani, sans-serif',
        fontSize: 11,
        fontWeight: isLocal ? '700' : '500',
        fill: color,
      });
      const pctText = new Text({ text: `${pct}%`, style: pctStyle });
      pctText.x = xOffset + 2;
      pctText.y = 32;
      this.topBar.addChild(pctText);

      xOffset += 48;
    }
  }

  private renderPips(snapshot: GameSnapshot, time: number): void {
    const localPlayer = snapshot.players.find(p => p.playerId === this.localPlayerId);
    if (!localPlayer) return;

    const height = this.renderer.app.screen.height;
    const pipY = height - 80;
    let pipX = 20;

    // BLITZ pip
    this.drawPip(pipX, pipY, 'BLITZ', localPlayer, snapshot, time);
    pipX += 68;

    // Order pip
    if (localPlayer.orderSlot) {
      this.drawPip(pipX, pipY, localPlayer.orderSlot, localPlayer, snapshot, time);
    }
  }

  private drawPip(x: number, y: number, label: string, player: PlayerSnapshot, snapshot: GameSnapshot, time: number): void {
    const pip = new Graphics();
    const isBlitz = label === 'BLITZ';
    const isLocked = isBlitz && snapshot.tick < BLITZ_LOCKOUT_TICKS && !player.blitzUsed;
    const isActive = isBlitz ? player.blitzActive : player.orderActive;
    const isUsed = isBlitz && player.blitzUsed && !player.blitzActive;

    const radius = 28;
    let color = 0x4488ff;
    let alpha = 0.8;

    if (isLocked) {
      color = 0x555555;
      alpha = 0.5;
    } else if (isUsed) {
      color = 0x333333;
      alpha = 0.4;
    } else if (isActive) {
      color = 0xffaa00;
      alpha = 0.9 + 0.1 * Math.sin(time * 8);
    }

    // Pip background
    pip.circle(0, 0, radius);
    pip.fill({ color, alpha });
    pip.circle(0, 0, radius);
    pip.stroke({ width: 2, color: isActive ? 0xffdd00 : 0x556677, alpha: 0.7 });

    // Lock countdown ring for BLITZ
    if (isLocked) {
      const progress = snapshot.tick / BLITZ_LOCKOUT_TICKS;
      const startAngle = -Math.PI / 2;
      const endAngle = startAngle + progress * Math.PI * 2;
      pip.arc(0, 0, radius + 3, startAngle, endAngle);
      pip.stroke({ width: 3, color: 0x4488ff, alpha: 0.6 });
    }

    // Active countdown ring
    if (isActive) {
      const remaining = isBlitz ? player.blitzRemainingTicks : player.orderRemainingTicks;
      const total = isBlitz ? 20 : player.orderRemainingTicks; // Approximate
      const progress = remaining / Math.max(1, total);
      const startAngle = -Math.PI / 2;
      const endAngle = startAngle + progress * Math.PI * 2;
      pip.arc(0, 0, radius + 3, startAngle, endAngle);
      pip.stroke({ width: 3, color: 0xffaa00, alpha: 0.8 });
    }

    const pipContainer = new Container();
    pipContainer.x = x + radius;
    pipContainer.y = y;
    pipContainer.addChild(pip);

    // Label
    const labelStyle = new TextStyle({
      fontFamily: 'Orbitron, sans-serif',
      fontSize: isBlitz ? 9 : 8,
      fontWeight: '700',
      fill: 0xffffff,
    });
    const labelText = new Text({ text: label, style: labelStyle });
    labelText.anchor.set(0.5);
    labelText.y = 1;
    pipContainer.addChild(labelText);

    // Pip is interactive for activation
    pipContainer.eventMode = 'static';
    pipContainer.cursor = 'pointer';
    pipContainer.label = `pip-${label}`;
    pipContainer.on('pointerdown', (e: import('pixi.js').FederatedPointerEvent) => {
      e.stopPropagation();
      this.onPipClick?.(label);
    });

    this.pips.addChild(pipContainer);
  }

  private renderSiegeAlerts(snapshot: GameSnapshot, time: number): void {
    // Check if local player's capital is under siege
    const localPlayer = snapshot.players.find(p => p.playerId === this.localPlayerId);
    if (!localPlayer) return;

    const capitalSiege = snapshot.planets.find(p =>
      p.siegeState === SiegeState.SIEGED || p.siegeState === SiegeState.LAST_STAND
    );

    if (!capitalSiege) return;

    const width = this.renderer.app.screen.width;
    const height = this.renderer.app.screen.height;
    const isLastStand = capitalSiege.siegeState === SiegeState.LAST_STAND;
    const pulseRate = isLastStand ? 2.4 : 1.2;
    const pulseAlpha = 0.3 + 0.2 * Math.sin(time * pulseRate * Math.PI * 2);

    // Edge vignette
    const vignette = new Graphics();
    const vignetteSize = isLastStand ? 24 : 16;
    vignette.rect(0, 0, width, vignetteSize);
    vignette.fill({ color: 0xff0000, alpha: pulseAlpha * 0.3 });
    vignette.rect(0, height - vignetteSize, width, vignetteSize);
    vignette.fill({ color: 0xff0000, alpha: pulseAlpha * 0.3 });
    vignette.rect(0, 0, vignetteSize, height);
    vignette.fill({ color: 0xff0000, alpha: pulseAlpha * 0.3 });
    vignette.rect(width - vignetteSize, 0, vignetteSize, height);
    vignette.fill({ color: 0xff0000, alpha: pulseAlpha * 0.3 });
    this.alerts.addChild(vignette);

    // Last Stand toast
    if (isLastStand) {
      const toastBg = new Graphics();
      toastBg.roundRect(width / 2 - 200, 60, 400, 40, 6);
      toastBg.fill({ color: 0x660000, alpha: 0.9 });
      this.alerts.addChild(toastBg);

      const toastStyle = new TextStyle({
        fontFamily: 'Orbitron, sans-serif',
        fontSize: 14,
        fontWeight: '900',
        fill: 0xff4444,
        letterSpacing: 3,
      });
      const toast = new Text({ text: 'LAST STAND — RETAKE YOUR CAPITAL', style: toastStyle });
      toast.anchor.set(0.5);
      toast.x = width / 2;
      toast.y = 80;
      this.alerts.addChild(toast);
    }
  }
}
