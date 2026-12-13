import type { ClientMessage, ServerMessage } from './protocol';

export class Multiplayer {
  private socket?: WebSocket;
  private pending?: Promise<void>;
  onMessage: (message: ServerMessage) => void = () => {};
  onDisconnect: () => void = () => {};

  connect(): Promise<void> {
    if (this.socket?.readyState === WebSocket.OPEN) return Promise.resolve();
    if (this.pending) return this.pending;
    this.pending = new Promise<void>((resolve, reject) => {
      const url = new URL('/ws', window.location.href); url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = this.socket = new WebSocket(url);
      const timer = window.setTimeout(() => { socket.close(); reject(new Error('Connection timed out. Check that the game server is running.')); }, 8000);
      socket.onopen = () => { clearTimeout(timer); resolve(); };
      socket.onerror = () => { clearTimeout(timer); reject(new Error('Could not connect. Start the server with npm run dev, or open the deployed game URL.')); };
      socket.onclose = () => { clearTimeout(timer); this.pending = undefined; this.onDisconnect(); };
      socket.onmessage = event => {
        try { this.onMessage(JSON.parse(event.data)); } catch (error) { console.error('Invalid game message', error); }
      };
    }).finally(() => { this.pending = undefined; });
    return this.pending;
  }

  send(message: ClientMessage) { if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message)); }
  leave() { this.send({ type: 'leave' }); }
}
