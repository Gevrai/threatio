/**
 * THREATIO — Lobby & End Screen UI
 * DOM-based UI overlays for lobby and end-of-match screens.
 */

export type LobbyAction =
  | { type: 'host' }
  | { type: 'join'; code: string }
  | { type: 'add_bot'; difficulty: 'Fodder' | 'Rival' | 'Warlord' }
  | { type: 'remove_bot' }
  | { type: 'start' }
  | { type: 'set_name'; name: string };

export type LobbyCallback = (action: LobbyAction) => void;

export class LobbyUI {
  private container: HTMLElement;
  private callback: LobbyCallback;
  private root: HTMLElement | null = null;

  constructor(container: HTMLElement, callback: LobbyCallback) {
    this.container = container;
    this.callback = callback;
  }

  show(roomCode?: string, isHost?: boolean, players?: Array<{ name: string; color: string; isBot: boolean }>): void {
    this.hide();
    this.root = document.createElement('div');
    this.root.id = 'lobby-ui';
    this.root.innerHTML = `
      <style>
        #lobby-ui {
          position: absolute; top: 0; left: 0; width: 100%; height: 100%;
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          background: radial-gradient(ellipse at center, #0d1020 0%, #060610 100%);
          font-family: 'Orbitron', 'Rajdhani', sans-serif; color: #eef;
          z-index: 100;
        }
        #lobby-ui h1 {
          font-size: 48px; font-weight: 900; letter-spacing: 8px;
          background: linear-gradient(135deg, #4488ff, #44ffaa, #ffaa44);
          -webkit-background-clip: text; -webkit-text-fill-color: transparent;
          margin-bottom: 8px;
        }
        #lobby-ui .subtitle { color: #667; font-size: 13px; letter-spacing: 4px; margin-bottom: 40px; }
        #lobby-ui .btn {
          display: inline-block; padding: 14px 36px; margin: 8px;
          border: 2px solid #4488ff; border-radius: 8px;
          background: rgba(68, 136, 255, 0.1); color: #aaccff;
          font-family: 'Orbitron', sans-serif; font-size: 14px; font-weight: 700;
          letter-spacing: 3px; cursor: pointer; transition: all 0.2s;
        }
        #lobby-ui .btn:hover { background: rgba(68, 136, 255, 0.3); color: #fff; transform: scale(1.03); }
        #lobby-ui .btn.primary { border-color: #44ff88; color: #44ff88; background: rgba(68, 255, 136, 0.1); }
        #lobby-ui .btn.primary:hover { background: rgba(68, 255, 136, 0.3); color: #fff; }
        #lobby-ui .btn.danger { border-color: #ff4444; color: #ff6666; background: rgba(255,68,68,0.08); }
        #lobby-ui input {
          padding: 12px 20px; margin: 8px; border: 2px solid #334;
          border-radius: 8px; background: #0a0a1a; color: #eef;
          font-family: 'Orbitron', sans-serif; font-size: 18px; font-weight: 700;
          letter-spacing: 6px; text-align: center; width: 160px;
          text-transform: uppercase;
        }
        #lobby-ui input:focus { outline: none; border-color: #4488ff; }
        #lobby-ui .room-code {
          font-size: 36px; font-weight: 900; letter-spacing: 10px;
          color: #ffcc44; margin: 16px 0;
        }
        #lobby-ui .player-list { margin: 20px 0; text-align: center; }
        #lobby-ui .player-item {
          display: inline-block; padding: 6px 16px; margin: 4px;
          border-radius: 20px; font-size: 13px; letter-spacing: 2px;
        }
        #lobby-ui .section { margin: 20px 0; text-align: center; }
        #lobby-ui .bot-controls { margin: 16px 0; }
        #lobby-ui .bot-controls .btn { padding: 8px 20px; font-size: 11px; }
        #lobby-ui .name-input {
          padding: 10px 16px; margin: 8px; width: 200px; font-size: 14px;
          letter-spacing: 2px;
        }
      </style>
      <h1>THREATIO</h1>
      <p class="subtitle">TERRITORY IS ECONOMY</p>
      ${this.renderContent(roomCode, isHost, players)}
    `;

    this.container.appendChild(this.root);
    this.attachEvents(roomCode, isHost);
  }

  private renderContent(roomCode?: string, isHost?: boolean, players?: Array<{ name: string; color: string; isBot: boolean }>): string {
    if (!roomCode) {
      // Initial screen — host or join
      return `
        <div class="section">
          <input class="name-input" id="player-name" type="text" placeholder="YOUR NAME" maxlength="12" value="Player" />
        </div>
        <div class="section">
          <button class="btn primary" id="btn-host">HOST GAME</button>
        </div>
        <div class="section" style="display:flex;align-items:center;gap:0">
          <input id="join-code" type="text" placeholder="CODE" maxlength="4" />
          <button class="btn" id="btn-join">JOIN</button>
        </div>
        <div class="section" style="margin-top:32px">
          <button class="btn" id="btn-solo" style="font-size:11px;padding:10px 24px;border-color:#667">SOLO VS BOTS</button>
        </div>
      `;
    }

    // In lobby
    const playerList = (players ?? []).map(p =>
      `<span class="player-item" style="background:${p.color}33;border:1px solid ${p.color}">${p.name}${p.isBot ? ' 🤖' : ''}</span>`
    ).join('');

    return `
      <div class="room-code">${roomCode}</div>
      <p style="color:#667;font-size:12px;letter-spacing:3px;margin-bottom:20px">SHARE THIS CODE TO JOIN</p>
      <div class="player-list">${playerList}</div>
      ${isHost ? `
        <div class="bot-controls">
          <button class="btn" id="btn-add-bot">+ ADD BOT</button>
          <button class="btn danger" id="btn-remove-bot">- REMOVE BOT</button>
        </div>
        <div class="section">
          <button class="btn primary" id="btn-start">START GAME</button>
        </div>
      ` : `
        <p style="color:#667;font-size:12px;margin-top:20px">WAITING FOR HOST TO START...</p>
      `}
    `;
  }

  private attachEvents(roomCode?: string, isHost?: boolean): void {
    if (!this.root) return;

    if (!roomCode) {
      this.root.querySelector('#btn-host')?.addEventListener('click', () => {
        const name = (this.root!.querySelector('#player-name') as HTMLInputElement)?.value || 'Player';
        this.callback({ type: 'set_name', name });
        this.callback({ type: 'host' });
      });

      this.root.querySelector('#btn-join')?.addEventListener('click', () => {
        const code = (this.root!.querySelector('#join-code') as HTMLInputElement)?.value;
        const name = (this.root!.querySelector('#player-name') as HTMLInputElement)?.value || 'Player';
        if (code && code.length >= 4) {
          this.callback({ type: 'set_name', name });
          this.callback({ type: 'join', code: code.toUpperCase() });
        }
      });

      this.root.querySelector('#btn-solo')?.addEventListener('click', () => {
        const name = (this.root!.querySelector('#player-name') as HTMLInputElement)?.value || 'Player';
        this.callback({ type: 'set_name', name });
        this.callback({ type: 'host' });
        setTimeout(() => {
          this.callback({ type: 'add_bot', difficulty: 'Rival' });
          setTimeout(() => this.callback({ type: 'start' }), 200);
        }, 500);
      });
    } else if (isHost) {
      this.root.querySelector('#btn-start')?.addEventListener('click', () => {
        this.callback({ type: 'start' });
      });
      this.root.querySelector('#btn-add-bot')?.addEventListener('click', () => {
        this.callback({ type: 'add_bot', difficulty: 'Rival' });
      });
      this.root.querySelector('#btn-remove-bot')?.addEventListener('click', () => {
        this.callback({ type: 'remove_bot' });
      });
    }
  }

  hide(): void {
    if (this.root) {
      this.root.remove();
      this.root = null;
    }
  }
}

export class EndScreenUI {
  private container: HTMLElement;
  private root: HTMLElement | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  show(
    winnerName: string,
    winnerColor: string,
    stats: { players: Array<{ name: string; color: string; territory: number; eliminated: boolean }> },
    onRematch: () => void
  ): void {
    this.hide();
    this.root = document.createElement('div');
    this.root.id = 'end-screen';

    const playerStats = stats.players.map(p => `
      <div style="display:flex;align-items:center;gap:12px;padding:8px 20px;margin:4px 0;
        background:${p.color}15;border-left:3px solid ${p.color};border-radius:4px">
        <span style="color:${p.color};font-weight:700;font-size:14px">${p.name}</span>
        <span style="color:#889;font-size:12px">⬡ ${p.territory}</span>
        ${p.eliminated ? '<span style="color:#f44;font-size:10px">ELIMINATED</span>' : ''}
      </div>
    `).join('');

    this.root.innerHTML = `
      <style>
        #end-screen {
          position: absolute; top: 0; left: 0; width: 100%; height: 100%;
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          background: radial-gradient(ellipse at center, rgba(10,15,30,0.95) 0%, rgba(5,5,15,0.98) 100%);
          font-family: 'Orbitron', 'Rajdhani', sans-serif; color: #eef;
          z-index: 200; animation: fadeIn 0.5s ease;
        }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        #end-screen h2 { font-size: 14px; color: #667; letter-spacing: 6px; margin-bottom: 8px; }
        #end-screen .winner-name {
          font-size: 42px; font-weight: 900; letter-spacing: 6px; margin-bottom: 32px;
        }
        #end-screen .stats { margin: 20px 0; width: 320px; }
        #end-screen .btn-rematch {
          padding: 16px 48px; margin-top: 32px;
          border: 2px solid #44ff88; border-radius: 8px;
          background: rgba(68, 255, 136, 0.1); color: #44ff88;
          font-family: 'Orbitron', sans-serif; font-size: 16px; font-weight: 700;
          letter-spacing: 4px; cursor: pointer; transition: all 0.2s;
        }
        #end-screen .btn-rematch:hover { background: rgba(68, 255, 136, 0.3); color: #fff; transform: scale(1.05); }
      </style>
      <h2>VICTORY</h2>
      <div class="winner-name" style="color:${winnerColor}">${winnerName}</div>
      <div class="stats">${playerStats}</div>
      <button class="btn-rematch" id="btn-rematch">REMATCH</button>
    `;

    this.container.appendChild(this.root);

    this.root.querySelector('#btn-rematch')?.addEventListener('click', onRematch);
  }

  hide(): void {
    if (this.root) {
      this.root.remove();
      this.root = null;
    }
  }
}

export class DisconnectUI {
  private container: HTMLElement;
  private root: HTMLElement | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  show(onReturn: () => void): void {
    this.hide();
    this.root = document.createElement('div');
    this.root.id = 'disconnect-screen';

    this.root.innerHTML = `
      <style>
        #disconnect-screen {
          position: absolute; top: 0; left: 0; width: 100%; height: 100%;
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          background: radial-gradient(ellipse at center, rgba(20,10,10,0.96) 0%, rgba(10,5,5,0.99) 100%);
          font-family: 'Orbitron', 'Rajdhani', sans-serif; color: #eef;
          z-index: 200; animation: fadeIn 0.4s ease;
        }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        #disconnect-screen .icon { font-size: 48px; margin-bottom: 16px; }
        #disconnect-screen h2 {
          font-size: 22px; font-weight: 900; letter-spacing: 4px; color: #ff6644; margin-bottom: 12px;
        }
        #disconnect-screen p { color: #889; font-size: 13px; letter-spacing: 2px; margin-bottom: 32px; }
        #disconnect-screen .btn-return {
          padding: 14px 40px; border: 2px solid #4488ff; border-radius: 8px;
          background: rgba(68, 136, 255, 0.1); color: #aaccff;
          font-family: 'Orbitron', sans-serif; font-size: 14px; font-weight: 700;
          letter-spacing: 3px; cursor: pointer; transition: all 0.2s;
        }
        #disconnect-screen .btn-return:hover { background: rgba(68, 136, 255, 0.3); color: #fff; transform: scale(1.03); }
      </style>
      <div class="icon">⚡</div>
      <h2>HOST DISCONNECTED</h2>
      <p>THE HOST LEFT THE GAME</p>
      <button class="btn-return" id="btn-return-lobby">RETURN TO LOBBY</button>
    `;

    this.container.appendChild(this.root);
    this.root.querySelector('#btn-return-lobby')?.addEventListener('click', onReturn);
  }

  hide(): void {
    if (this.root) {
      this.root.remove();
      this.root = null;
    }
  }
}
