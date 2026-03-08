/**
 * THREATIO — Main Game Controller
 * Orchestrates all systems: lobby → match setup → game loop → end screen.
 */
import { GameStateManager } from '@/systems/GameStateManager';
import type { GameEvent, GameSnapshot } from '@/systems/GameStateManager';
import { GameRenderer } from '@/render/GameRenderer';
import { PlanetRenderer } from '@/render/PlanetRenderer';
import { FleetRenderer } from '@/render/FleetRenderer';
import { HudRenderer } from '@/render/HudRenderer';
import { ParticleSystem } from '@/render/ParticleSystem';
import { InputSystem } from '@/input/InputSystem';
import { LobbyUI, EndScreenUI, DisconnectUI } from '@/ui/Screens';
import { AudioSystem } from '@/audio/AudioSystem';
import { BotAI } from '@/ai/BotAI';
import { NetworkManager } from '@/net/NetworkManager';
import { buildMap } from '@/maps/MapBuilder';
import { getMapForPlayerCount, getMapByName } from '@/maps/MapDefinitions';
import type { MapDefinition } from '@/maps/MapDefinitions';
import { MatchPhase, OrderType, PLAYER_COLORS } from '@/config';
import type { PlayerComponent } from '@/components';

export class Game {
  // Core
  private gsm: GameStateManager;
  private renderer: GameRenderer;
  private planetRenderer: PlanetRenderer;
  private fleetRenderer: FleetRenderer;
  private hudRenderer: HudRenderer;
  private particleSystem!: ParticleSystem;
  private inputSystem: InputSystem;
  private audio: AudioSystem;
  private botAI: BotAI;
  private network: NetworkManager;
  private lobbyUI: LobbyUI;
  private endScreen: EndScreenUI;
  private disconnectUI: DisconnectUI;

  // State
  private container: HTMLElement;
  private localPlayerId = 1;
  private playerName = 'Player';
  private isHost = true;
  private mapDef: MapDefinition | null = null;
  private entityToMapId = new Map<number, number>();
  private playerColors = new Map<number, string>();
  private bots: Array<{ name: string; difficulty: 'Fodder' | 'Rival' | 'Warlord' }> = [];
  private lobbyPlayers: Array<{ name: string; color: string; isBot: boolean }> = [];
  private latestSnapshot: GameSnapshot | null = null;
  private animationFrameId = 0;
  private networkPeers: string[] = []; // peer IDs of remote players

  constructor(container: HTMLElement) {
    this.container = container;
    this.gsm = new GameStateManager();
    this.renderer = new GameRenderer();
    this.planetRenderer = new PlanetRenderer(this.renderer);
    this.fleetRenderer = new FleetRenderer(this.renderer);
    this.hudRenderer = new HudRenderer(this.renderer);
    this.inputSystem = new InputSystem(this.renderer, this.fleetRenderer);
    this.audio = new AudioSystem();
    this.botAI = new BotAI();
    this.network = new NetworkManager();
    this.lobbyUI = new LobbyUI(container, (action) => this.handleLobbyAction(action));
    this.endScreen = new EndScreenUI(container);
    this.disconnectUI = new DisconnectUI(container);
  }

  async init(): Promise<void> {
    await this.renderer.init(this.container);
    this.particleSystem = new ParticleSystem(this.renderer);
    this.audio.init();

    // Show lobby
    this.lobbyUI.show();
  }

  private handleLobbyAction(action: import('@/ui/Screens').LobbyAction): void {
    switch (action.type) {
      case 'set_name':
        this.playerName = action.name;
        break;

      case 'host':
        this.isHost = true;
        this.lobbyPlayers = [{ name: this.playerName, color: PLAYER_COLORS[0], isBot: false }];
        this.hostMultiplayer();
        break;

      case 'join':
        this.isHost = false;
        this.joinMultiplayer(action.code);
        break;

      case 'add_bot': {
        const botNames = ['Nexus', 'Vortex', 'Eclipse', 'Pulsar', 'Nova'];
        const botName = botNames[this.bots.length % botNames.length];
        const botColor = PLAYER_COLORS[(this.lobbyPlayers.length) % PLAYER_COLORS.length];
        this.bots.push({ name: botName, difficulty: action.difficulty });
        this.lobbyPlayers.push({ name: `${botName} 🤖`, color: botColor, isBot: true });
        this.updateLobbyUI('LOCAL');
        break;
      }

      case 'remove_bot':
        if (this.bots.length > 0) {
          this.bots.pop();
          this.lobbyPlayers.pop();
          this.updateLobbyUI('LOCAL');
        }
        break;

      case 'start':
        this.startGame();
        break;
    }
  }

  private updateLobbyUI(code: string): void {
    this.lobbyUI.show(code, this.isHost, this.lobbyPlayers);
  }

  /** Host a multiplayer room via P2P */
  private async hostMultiplayer(): Promise<void> {
    try {
      const code = await this.network.hostGame();

      // Listen for remote players joining
      this.network.onEvent((event) => {
        if (event.type === 'player_joined') {
          const color = PLAYER_COLORS[this.lobbyPlayers.length % PLAYER_COLORS.length];
          this.networkPeers.push(event.peerId);
          this.lobbyPlayers.push({ name: event.name, color, isBot: false });
          this.updateLobbyUI(code);
        } else if (event.type === 'player_left') {
          const idx = this.networkPeers.indexOf(event.peerId);
          if (idx >= 0) {
            this.networkPeers.splice(idx, 1);
            // Remove corresponding non-bot, non-host player from lobby
            const playerIdx = 1 + idx; // skip host at index 0
            if (playerIdx < this.lobbyPlayers.length && !this.lobbyPlayers[playerIdx].isBot) {
              this.lobbyPlayers.splice(playerIdx, 1);
            }
            this.updateLobbyUI(code);
          }
        } else if (event.type === 'fleet_order') {
          this.gsm.sendFleet(event.order);
        } else if (event.type === 'order_activation') {
          this.gsm.activateOrder(event.activation);
        }
      });

      this.updateLobbyUI(code);
    } catch (err) {
      console.error('[Game] Failed to host:', err);
      // Fall back to local-only mode
      this.updateLobbyUI('LOCAL');
    }
  }

  private async joinMultiplayer(code: string): Promise<void> {
    try {
      await this.network.joinGame(code);
      this.isHost = false;
      this.lobbyUI.show(code, false, [{ name: this.playerName, color: PLAYER_COLORS[0], isBot: false }]);

      this.network.onEvent((event) => {
        if (event.type === 'snapshot') {
          this.latestSnapshot = event.snapshot;
        } else if (event.type === 'game_start') {
          this.initializeClientGame(event.data);
        } else if (event.type === 'host_disconnected') {
          this.handleHostDisconnect();
        }
      });
    } catch (err) {
      console.error('[Game] Failed to join:', err);
      this.lobbyUI.show();
    }
  }

  private startGame(): void {
    // Determine player count and select map
    const humanCount = 1 + this.networkPeers.length;
    const playerCount = humanCount + this.bots.length;
    const mapDef = getMapForPlayerCount(playerCount);

    // Validate human players fit available spawn slots
    const spawnSlots = mapDef.planets.filter(p => p.startingOwner !== null).length;
    if (humanCount > spawnSlots) {
      console.warn(`[Game] ${humanCount} human players exceed ${spawnSlots} spawn slots`);
      return; // stay in lobby
    }

    // Trim excess bots to fit remaining spawn slots
    while (humanCount + this.bots.length > spawnSlots && this.bots.length > 0) {
      this.bots.pop();
      this.lobbyPlayers.pop();
    }

    this.lobbyUI.hide();
    this.mapDef = mapDef;

    // Build player name list: host + remote peers
    const playerNames = [this.playerName];
    for (const peerId of this.networkPeers) {
      playerNames.push(peerId.slice(-4));
    }

    // Build the map
    const result = buildMap(
      this.gsm.world,
      this.mapDef,
      playerNames,
      this.bots
    );

    // Set up entity mapping
    this.entityToMapId.clear();
    for (const [mapId, entityId] of result.planetEntityMap) {
      this.entityToMapId.set(entityId, mapId);
    }

    // Set up player colors
    this.playerColors.clear();
    for (const pId of this.gsm.world.query('Player')) {
      const p = this.gsm.world.getComponent<PlayerComponent>(pId, 'Player')!;
      this.playerColors.set(p.playerId, p.color);
    }

    // Configure sector system
    this.gsm.sectorSystem.setSectors(result.sectors);

    // Register bots with AI
    for (const pId of this.gsm.world.query('Player')) {
      const p = this.gsm.world.getComponent<PlayerComponent>(pId, 'Player')!;
      if (p.isBot && p.botDifficulty) {
        this.botAI.registerBot(p.playerId, p.botDifficulty);
      }
    }

    // Set local player
    this.localPlayerId = 1;
    this.hudRenderer.setLocalPlayerId(this.localPlayerId);
    this.inputSystem.setLocalPlayerId(this.localPlayerId);

    // Set up rendering
    this.planetRenderer.setMap(this.mapDef);
    this.planetRenderer.setEntityMapping(this.entityToMapId);
    this.fleetRenderer.setMap(this.mapDef);
    this.fleetRenderer.setEntityMapping(this.entityToMapId);
    this.inputSystem.setMap(this.mapDef, this.entityToMapId);

    // Center camera
    this.renderer.centerOnMap(1100, 900);

    // Set up input handler
    this.inputSystem.setHandler((event) => {
      switch (event.type) {
        case 'fleet_order':
          if (event.sourcePlanetId !== undefined && event.targetPlanetId !== undefined) {
            const order = {
              playerId: this.localPlayerId,
              sourcePlanetId: event.sourcePlanetId,
              targetPlanetId: event.targetPlanetId,
              armyPercent: event.armyPercent ?? 0.5,
            };
            this.gsm.sendFleet(order);
            if (!this.isHost) this.network.sendFleetOrder(order);
            this.audio.playSend();
          }
          break;
        case 'blitz_activate': {
          const activation = { playerId: this.localPlayerId, orderType: OrderType.BLITZ };
          this.gsm.activateOrder(activation);
          if (!this.isHost) this.network.sendOrderActivation(activation);
          break;
        }
        case 'order_activate': {
          if (event.targetPlanetId !== undefined && event.orderType) {
            // Targeted order with planet already selected
            const activation = {
              playerId: this.localPlayerId,
              orderType: event.orderType as OrderType,
              targetPlanetId: event.targetPlanetId,
            };
            this.gsm.activateOrder(activation);
            if (!this.isHost) this.network.sendOrderActivation(activation);
          } else {
            // Non-targeted order or need to enter target selection
            const player = this.findLocalPlayer();
            if (!player?.orderSlot) break;
            const orderType = player.orderSlot;
            if (orderType === OrderType.RUPTURE || orderType === OrderType.WARP_JAM) {
              // Enter target selection mode
              this.inputSystem.enterTargetSelectMode(orderType);
            } else {
              const activation = { playerId: this.localPlayerId, orderType };
              this.gsm.activateOrder(activation);
              if (!this.isHost) this.network.sendOrderActivation(activation);
            }
          }
          break;
        }
      }
    });

    // Wire HUD pip clicks to input system
    this.hudRenderer.setOnPipClick((label) => {
      if (label === 'BLITZ') {
        this.inputSystem.activateBlitz();
      } else {
        this.inputSystem.activateOrder();
      }
    });

    // Wire up game events for audio/particles
    this.gsm.eventBus.on((event) => this.handleGameEvent(event));

    // Wire up tick callback for bot AI and snapshot
    this.gsm.onTick((tick, events) => {
      // Bot AI runs on host
      const botOrders = this.botAI.think(this.gsm);
      for (const order of botOrders) {
        this.gsm.sendFleet(order);
      }

      // Update latest snapshot
      this.latestSnapshot = this.gsm.getSnapshot();

      // Broadcast snapshot to connected peers (host only)
      if (this.isHost && this.networkPeers.length > 0) {
        this.network.broadcastSnapshot(this.latestSnapshot);
        if (events.length > 0) {
          this.network.broadcastEvents(events);
        }
      }

      // Check for match end
      if (this.gsm.matchPhase === MatchPhase.ENDED) {
        this.showEndScreen();
      }
    });

    // Build peer -> playerId mapping and register with network for validation
    const peerPlayerMap = new Map<string, number>();
    for (let i = 0; i < this.networkPeers.length; i++) {
      peerPlayerMap.set(this.networkPeers[i], i + 2); // host=1, peers start at 2
    }
    this.network.setPeerPlayerMap(peerPlayerMap);

    // Start the match
    this.gsm.startMatch();

    // Broadcast game start with full initialization data to remote peers
    if (this.isHost && this.networkPeers.length > 0) {
      const entityMapping: Array<[number, number]> = [];
      for (const [entityId, mapId] of this.entityToMapId) {
        entityMapping.push([entityId, mapId]);
      }
      const peerPlayerObj: Record<string, number> = {};
      for (const [peerId, playerId] of peerPlayerMap) {
        peerPlayerObj[peerId] = playerId;
      }
      this.network.broadcastGameStart({
        snapshot: this.gsm.getSnapshot(),
        mapName: this.mapDef!.name,
        entityMapping,
        peerPlayerMap: peerPlayerObj,
      });
    }

    this.startRenderLoop();

    // Wire planet input listeners after first render creates planet containers
    requestAnimationFrame(() => {
      const containers = new Map<number, import('pixi.js').Container>();
      for (const [entityId] of this.entityToMapId) {
        const container = this.planetRenderer.getContainer(entityId);
        if (container) containers.set(entityId, container);
      }
      this.inputSystem.setupPlanetListeners(containers);
    });
  }

  /** Client-side: full initialization when receiving game_start from host */
  private initializeClientGame(data: import('@/net/NetworkManager').GameStartData): void {
    const mapDef = getMapByName(data.mapName);
    if (!mapDef) {
      console.error('[Game] Unknown map:', data.mapName);
      return;
    }
    this.mapDef = mapDef;

    // Reconstruct entity mapping
    this.entityToMapId.clear();
    for (const [entityId, mapId] of data.entityMapping) {
      this.entityToMapId.set(entityId, mapId);
    }

    // Derive local playerId from peerPlayerMap
    const myPeerId = this.network.localPeerId;
    this.localPlayerId = data.peerPlayerMap[myPeerId] ?? 1;

    // Set player colors from snapshot
    this.playerColors.clear();
    for (const p of data.snapshot.players) {
      this.playerColors.set(p.playerId, p.color);
    }

    this.latestSnapshot = data.snapshot;

    // Configure renderers
    this.planetRenderer.setMap(this.mapDef);
    this.planetRenderer.setEntityMapping(this.entityToMapId);
    this.fleetRenderer.setMap(this.mapDef);
    this.fleetRenderer.setEntityMapping(this.entityToMapId);
    this.inputSystem.setMap(this.mapDef, this.entityToMapId);

    // Set local player identity on HUD and input
    this.hudRenderer.setLocalPlayerId(this.localPlayerId);
    this.inputSystem.setLocalPlayerId(this.localPlayerId);

    // Center camera
    this.renderer.centerOnMap(1100, 900);

    // Set up input handler (client sends actions to host via network)
    this.inputSystem.setHandler((event) => {
      switch (event.type) {
        case 'fleet_order':
          if (event.sourcePlanetId !== undefined && event.targetPlanetId !== undefined) {
            const order = {
              playerId: this.localPlayerId,
              sourcePlanetId: event.sourcePlanetId,
              targetPlanetId: event.targetPlanetId,
              armyPercent: event.armyPercent ?? 0.5,
            };
            this.network.sendFleetOrder(order);
            this.audio.playSend();
          }
          break;
        case 'blitz_activate': {
          const activation = { playerId: this.localPlayerId, orderType: OrderType.BLITZ };
          this.network.sendOrderActivation(activation);
          break;
        }
        case 'order_activate': {
          if (event.targetPlanetId !== undefined && event.orderType) {
            // Targeted order with planet already selected
            const activation = {
              playerId: this.localPlayerId,
              orderType: event.orderType as OrderType,
              targetPlanetId: event.targetPlanetId,
            };
            this.network.sendOrderActivation(activation);
          } else {
            // Non-targeted order or need to enter target selection
            // Use latest snapshot instead of ECS (client has no Player entities)
            const localSnap = this.latestSnapshot?.players.find(
              (p) => p.playerId === this.localPlayerId,
            );
            if (!localSnap?.orderSlot) break;
            const orderType = localSnap.orderSlot as OrderType;
            if (orderType === OrderType.RUPTURE || orderType === OrderType.WARP_JAM) {
              this.inputSystem.enterTargetSelectMode(orderType);
            } else {
              const activation = { playerId: this.localPlayerId, orderType };
              this.network.sendOrderActivation(activation);
            }
          }
          break;
        }
      }
    });

    // Wire HUD pip clicks
    this.hudRenderer.setOnPipClick((label) => {
      if (label === 'BLITZ') {
        this.inputSystem.activateBlitz();
      } else {
        this.inputSystem.activateOrder();
      }
    });

    this.lobbyUI.hide();
    this.startRenderLoop();

    // Wire planet input listeners after first render creates planet containers
    requestAnimationFrame(() => {
      const containers = new Map<number, import('pixi.js').Container>();
      for (const [entityId] of this.entityToMapId) {
        const container = this.planetRenderer.getContainer(entityId);
        if (container) containers.set(entityId, container);
      }
      this.inputSystem.setupPlanetListeners(containers);
    });
  }

  private handleGameEvent(event: GameEvent): void {
    switch (event.type) {
      case 'planet_captured': {
        this.audio.playCapture();
        const pos = this.getPlanetPosition(event.planetId as number);
        if (pos) {
          const color = this.playerColors.get(event.newOwner as number);
          this.particleSystem.emitCapture(pos.x, pos.y, parseInt((color ?? '#4488ff').replace('#', ''), 16));
        }
        break;
      }
      case 'three_way_battle': {
        this.audio.playCombat();
        const pos = this.getPlanetPosition(event.planetId as number);
        if (pos) this.particleSystem.emitCombat(pos.x, pos.y);
        break;
      }
      case 'blitz_activated':
        this.audio.playBlitz();
        break;
      case 'order_activated':
        this.audio.playOrder();
        break;
      case 'siege_start':
        this.audio.playSiegeWarn();
        break;
      case 'player_eliminated':
        this.audio.playElimination();
        break;
      case 'match_ended':
        this.audio.playVictory();
        break;
    }
  }

  private startRenderLoop(): void {
    const startTime = performance.now();

    const loop = () => {
      this.animationFrameId = requestAnimationFrame(loop);
      const time = (performance.now() - startTime) / 1000;
      const dt = 1 / 60;

      const snapshot = this.latestSnapshot ?? this.gsm.getSnapshot();
      this.inputSystem.updateSnapshot(snapshot);

      // Update renderers
      this.planetRenderer.update(snapshot, this.playerColors, time);
      this.fleetRenderer.update(snapshot, this.playerColors, time);
      this.hudRenderer.update(snapshot, time);
      this.particleSystem.update(dt);
    };

    loop();
  }

  private showEndScreen(): void {
    const snapshot = this.gsm.getSnapshot();
    const winner = snapshot.players.find(p => p.playerId === snapshot.winnerId);

    this.endScreen.show(
      winner?.name ?? 'Unknown',
      winner?.color ?? '#ffffff',
      {
        players: snapshot.players.map(p => ({
          name: p.name,
          color: p.color,
          territory: p.territoryCount,
          eliminated: p.eliminated,
        })),
      },
      () => this.rematch()
    );
  }

  private rematch(): void {
    // Clean up
    cancelAnimationFrame(this.animationFrameId);
    this.gsm.stopMatch();
    this.endScreen.hide();

    // Clear network event handlers to prevent duplicates on re-host/re-join
    this.network.clearEventHandlers();

    // Reset
    this.gsm = new GameStateManager();
    this.latestSnapshot = null;
    this.botAI = new BotAI();
    this.networkPeers = [];

    // Re-initialize renderers
    this.renderer.planetLayer.removeChildren();
    this.renderer.fleetLayer.removeChildren();
    this.renderer.effectLayer.removeChildren();
    this.renderer.supplyLineLayer.removeChildren();
    this.renderer.uiLayer.removeChildren();
    this.particleSystem = new ParticleSystem(this.renderer);

    this.planetRenderer = new PlanetRenderer(this.renderer);
    this.fleetRenderer = new FleetRenderer(this.renderer);
    this.hudRenderer = new HudRenderer(this.renderer);
    this.inputSystem = new InputSystem(this.renderer, this.fleetRenderer);

    // Show lobby
    this.lobbyUI.show();
  }

  private handleHostDisconnect(): void {
    cancelAnimationFrame(this.animationFrameId);
    this.disconnectUI.show(() => {
      this.disconnectUI.hide();
      this.rematch();
    });
  }

  private findLocalPlayer(): PlayerComponent | undefined {
    for (const pId of this.gsm.world.query('Player')) {
      const p = this.gsm.world.getComponent<PlayerComponent>(pId, 'Player')!;
      if (p.playerId === this.localPlayerId) return p;
    }
    return undefined;
  }

  private getPlanetPosition(entityId: number): { x: number; y: number } | undefined {
    if (!this.mapDef) return undefined;
    const mapId = this.entityToMapId.get(entityId);
    if (mapId === undefined) return undefined;
    const pDef = this.mapDef.planets.find(p => p.id === mapId);
    return pDef ? { x: pDef.x, y: pDef.y } : undefined;
  }

  destroy(): void {
    cancelAnimationFrame(this.animationFrameId);
    this.gsm.stopMatch();
    this.renderer.destroy();
    this.audio.destroy();
    this.network.destroy();
  }
}
