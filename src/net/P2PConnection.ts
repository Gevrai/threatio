/**
 * THREATIO — PeerJS WebRTC Connection Layer
 * Host creates room, clients join by code. Star topology.
 */
import Peer from 'peerjs';
import type { DataConnection } from 'peerjs';

export type ConnectionRole = 'host' | 'client';

export interface PeerMessage {
  channel: 'delta' | 'event';
  data: unknown;
}

export type MessageHandler = (peerId: string, msg: PeerMessage) => void;
export type ConnectionHandler = (peerId: string) => void;

export class P2PConnection {
  private peer: Peer | null = null;
  private connections = new Map<string, DataConnection>();
  role: ConnectionRole = 'host';
  roomCode = '';
  private messageHandler: MessageHandler | null = null;
  private connectHandler: ConnectionHandler | null = null;
  private disconnectHandler: ConnectionHandler | null = null;
  localPeerId = '';

  onMessage(handler: MessageHandler): void { this.messageHandler = handler; }
  onConnect(handler: ConnectionHandler): void { this.connectHandler = handler; }
  onDisconnect(handler: ConnectionHandler): void { this.disconnectHandler = handler; }

  /** Create a room as host. Returns the room code. */
  async createRoom(): Promise<string> {
    this.role = 'host';
    const code = this.generateRoomCode();
    this.roomCode = code;

    return new Promise((resolve, reject) => {
      this.peer = new Peer(`threatio-${code}`, {
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun.cloudflare.com:3478' },
          ],
        },
      });

      this.peer.on('open', (id) => {
        this.localPeerId = id;
        resolve(code);
      });

      this.peer.on('connection', (conn) => {
        this.setupConnection(conn);
      });

      this.peer.on('error', (err) => {
        console.error('[P2P] Host error:', err);
        reject(err);
      });
    });
  }

  /** Join an existing room as client */
  async joinRoom(code: string): Promise<void> {
    this.role = 'client';
    this.roomCode = code;

    return new Promise((resolve, reject) => {
      this.peer = new Peer({
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun.cloudflare.com:3478' },
          ],
        },
      });

      this.peer.on('open', (id) => {
        this.localPeerId = id;
        const conn = this.peer!.connect(`threatio-${code}`, { reliable: true });
        this.setupConnection(conn);

        conn.on('open', () => resolve());
        conn.on('error', (err) => reject(err));
      });

      this.peer.on('error', (err) => {
        console.error('[P2P] Client error:', err);
        reject(err);
      });
    });
  }

  private setupConnection(conn: DataConnection): void {
    const peerId = conn.peer;
    this.connections.set(peerId, conn);

    conn.on('open', () => {
      this.connectHandler?.(peerId);
    });

    conn.on('data', (data) => {
      this.messageHandler?.(peerId, data as PeerMessage);
    });

    conn.on('close', () => {
      this.connections.delete(peerId);
      this.disconnectHandler?.(peerId);
    });

    conn.on('error', (err) => {
      console.error(`[P2P] Connection error with ${peerId}:`, err);
    });
  }

  /** Send a message to a specific peer */
  send(peerId: string, msg: PeerMessage): void {
    const conn = this.connections.get(peerId);
    if (conn?.open) {
      conn.send(msg);
    }
  }

  /** Broadcast a message to all connected peers */
  broadcast(msg: PeerMessage): void {
    for (const [, conn] of this.connections) {
      if (conn.open) {
        conn.send(msg);
      }
    }
  }

  getConnectedPeerIds(): string[] {
    return [...this.connections.keys()];
  }

  destroy(): void {
    for (const [, conn] of this.connections) {
      conn.close();
    }
    this.connections.clear();
    this.peer?.destroy();
    this.peer = null;
  }

  private generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }
}
