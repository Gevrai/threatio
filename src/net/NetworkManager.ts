/**
 * THREATIO — Network Manager
 * Ties P2P connections to game state: host broadcasts deltas, clients send actions.
 */
import { P2PConnection } from './P2PConnection';
import type { PeerMessage } from './P2PConnection';
import type { GameStateManager, GameSnapshot, GameEvent } from '@/systems/GameStateManager';
import type { FleetOrder } from '@/systems/FleetMovementSystem';
import type { OrderActivation } from '@/systems/OrderSystem';

export interface GameStartData {
  snapshot: GameSnapshot;
  mapName: string;
  entityMapping: Array<[number, number]>;
  peerPlayerMap: Record<string, number>;
}

export type NetworkEvent =
  | { type: 'player_joined'; peerId: string; name: string }
  | { type: 'player_left'; peerId: string }
  | { type: 'game_start'; data: GameStartData }
  | { type: 'snapshot'; snapshot: GameSnapshot }
  | { type: 'fleet_order'; order: FleetOrder }
  | { type: 'order_activation'; activation: OrderActivation }
  | { type: 'host_disconnected' };

export class NetworkManager {
  private p2p: P2PConnection;
  private isHost = false;
  private peerPlayerMap = new Map<string, number>(); // peerId -> playerId
  private eventHandlers: Array<(event: NetworkEvent) => void> = [];

  constructor() {
    this.p2p = new P2PConnection();
  }

  get localPeerId(): string { return this.p2p.localPeerId; }

  onEvent(handler: (event: NetworkEvent) => void): void {
    this.eventHandlers.push(handler);
  }

  clearEventHandlers(): void {
    this.eventHandlers = [];
  }

  private emit(event: NetworkEvent): void {
    for (const h of this.eventHandlers) h(event);
  }

  get roomCode(): string { return this.p2p.roomCode; }
  get role(): string { return this.p2p.role; }

  /** Set the peerId -> playerId mapping for host-side validation */
  setPeerPlayerMap(map: Map<string, number>): void {
    this.peerPlayerMap = new Map(map);
  }

  async hostGame(): Promise<string> {
    this.isHost = true;
    const code = await this.p2p.createRoom();

    this.p2p.onConnect((peerId) => {
      this.emit({ type: 'player_joined', peerId, name: peerId.slice(-4) });
    });

    this.p2p.onDisconnect((peerId) => {
      this.emit({ type: 'player_left', peerId });
    });

    this.p2p.onMessage((peerId, msg) => {
      this.handleHostMessage(peerId, msg);
    });

    return code;
  }

  async joinGame(code: string): Promise<void> {
    this.isHost = false;
    await this.p2p.joinRoom(code);

    this.p2p.onMessage((_peerId, msg) => {
      this.handleClientMessage(msg);
    });

    this.p2p.onDisconnect(() => {
      this.emit({ type: 'host_disconnected' });
    });
  }

  /** Host: broadcast game state snapshot */
  broadcastSnapshot(snapshot: GameSnapshot): void {
    if (!this.isHost) return;
    this.p2p.broadcast({ channel: 'delta', data: { type: 'snapshot', snapshot } });
  }

  /** Host: broadcast game events */
  broadcastEvents(events: GameEvent[]): void {
    if (!this.isHost) return;
    if (events.length === 0) return;
    this.p2p.broadcast({ channel: 'event', data: { type: 'events', events } });
  }

  /** Host: broadcast game start with full initialization data */
  broadcastGameStart(data: GameStartData): void {
    if (!this.isHost) return;
    this.p2p.broadcast({ channel: 'event', data: { type: 'game_start', ...data } });
  }

  /** Client: send fleet order to host */
  sendFleetOrder(order: FleetOrder): void {
    if (this.isHost) return;
    this.p2p.broadcast({ channel: 'event', data: { type: 'fleet_order', order } });
  }

  /** Client: send order activation to host */
  sendOrderActivation(activation: OrderActivation): void {
    if (this.isHost) return;
    this.p2p.broadcast({ channel: 'event', data: { type: 'order_activation', activation } });
  }

  getConnectedPeers(): string[] {
    return this.p2p.getConnectedPeerIds();
  }

  destroy(): void {
    this.p2p.destroy();
  }

  private handleHostMessage(peerId: string, msg: PeerMessage): void {
    const boundPlayerId = this.peerPlayerMap.get(peerId);
    if (boundPlayerId === undefined) return; // unknown peer, reject

    const data = msg.data as { type: string; [key: string]: unknown };
    switch (data.type) {
      case 'fleet_order': {
        const order = { ...(data.order as FleetOrder), playerId: boundPlayerId };
        this.emit({ type: 'fleet_order', order });
        break;
      }
      case 'order_activation': {
        const activation = { ...(data.activation as OrderActivation), playerId: boundPlayerId };
        this.emit({ type: 'order_activation', activation });
        break;
      }
    }
  }

  private handleClientMessage(msg: PeerMessage): void {
    const data = msg.data as { type: string; [key: string]: unknown };
    switch (data.type) {
      case 'snapshot':
        this.emit({ type: 'snapshot', snapshot: data.snapshot as GameSnapshot });
        break;
      case 'game_start':
        this.emit({
          type: 'game_start',
          data: {
            snapshot: data.snapshot as GameSnapshot,
            mapName: data.mapName as string,
            entityMapping: data.entityMapping as Array<[number, number]>,
            peerPlayerMap: data.peerPlayerMap as Record<string, number>,
          },
        });
        break;
      case 'events':
        break;
    }
  }
}
