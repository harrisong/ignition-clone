import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { WebSocket } from 'ws';
import type { ClientMessage, ServerMessage } from '../src/protocol';

let process: ChildProcess;
let address = '';
const sockets: WebSocket[] = [];

class Peer {
  private messages: ServerMessage[] = [];
  private waiters: (() => void)[] = [];
  constructor(readonly socket: WebSocket) {
    socket.on('message', raw => { this.messages.push(JSON.parse(raw.toString())); this.waiters.splice(0).forEach(resolve => resolve()); });
  }
  send(message: ClientMessage) { this.socket.send(JSON.stringify(message)); }
  async next(type: ServerMessage['type'], predicate: (message: any) => boolean = () => true): Promise<any> {
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      const index = this.messages.findIndex(message => message.type === type && predicate(message));
      if (index >= 0) return this.messages.splice(index, 1)[0];
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Timed out waiting for ${type}`)), Math.max(1, deadline - Date.now()));
        this.waiters.push(() => { clearTimeout(timeout); resolve(); });
      });
    }
    throw new Error(`Timed out waiting for ${type}`);
  }
}

async function connect() {
  const socket = new WebSocket(address); sockets.push(socket); const peer = new Peer(socket);
  await new Promise<void>((resolve, reject) => { socket.on('open', resolve); socket.on('error', reject); });
  return peer;
}

beforeAll(async () => {
  process = spawn(globalThis.process.execPath, ['--import', 'tsx', 'server/index.ts'], { cwd: globalThis.process.cwd(), env: { ...globalThis.process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  address = await new Promise<string>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Server did not start')), 8000);
    process.stdout!.on('data', buffer => {
      const match = buffer.toString().match(/http:\/\/0\.0\.0\.0:(\d+)/);
      if (match) { clearTimeout(timeout); resolve(`ws://127.0.0.1:${match[1]}/ws`); }
    });
    process.once('error', reject);
    process.once('exit', code => { if (code) reject(new Error(`Server exited: ${code}`)); });
  });
});
afterAll(() => { sockets.forEach(socket => socket.terminate()); process?.kill(); });

describe('private multiplayer server', () => {
  it('pairs two drivers, enforces host authority, simulates both inputs, and handles a disconnect', async () => {
    const host = await connect(), guest = await connect(), stranger = await connect();
    host.send({ type: 'create', track: 'alpine', vehicle: 'buggy' });
    const created = await host.next('joined');
    expect(created.room.code).toMatch(/^[A-Z2-9]{6}$/);
    guest.send({ type: 'join', code: created.room.code.toLowerCase(), vehicle: 'police' });
    const joined = await guest.next('joined');
    expect(joined.slot).toBe(1); expect(joined.room.players).toHaveLength(2);
    stranger.send({ type: 'join', code: created.room.code, vehicle: 'bus' });
    expect((await stranger.next('error')).message).toContain('two drivers');

    guest.send({ type: 'configure', track: 'harbor' });
    const unchanged = await host.next('room', message => message.room.players.length === 2);
    expect(unchanged.room.track).toBe('alpine');
    guest.send({ type: 'start' });
    guest.send({ type: 'configure', vehicle: 'bus' });
    const lobby = await host.next('room', message => message.room.players.some((p: any) => p.vehicle === 'bus'));
    expect(lobby.room.phase).toBe('lobby');

    host.send({ type: 'start' });
    await host.next('room', message => message.room.phase === 'countdown');
    const start = await host.next('state', message => message.phase === 'racing');
    expect(start.cars).toHaveLength(6);
    const input = { throttle: 1, steer: 0, brake: false, boost: true };
    host.send({ type: 'input', input }); guest.send({ type: 'input', input });
    const moving = await host.next('state', message => message.cars[4].speed > 4 && message.cars[5].speed > 4);
    expect(moving.cars[4].x).not.toBe(start.cars[4].x);
    expect(moving.cars[5].boost).toBeLessThan(1);

    guest.socket.close();
    const remaining = await host.next('room', message => message.room.players.length === 1);
    expect(remaining.room.phase).toBe('lobby'); expect(remaining.notice).toContain('disconnected');
    stranger.send({ type: 'join', code: created.room.code, vehicle: 'police' });
    const rejoined = await stranger.next('joined');
    expect(rejoined.room.players).toHaveLength(2);
  }, 15000);

  it('keeps separate room configurations isolated and reports missing rooms', async () => {
    const a = await connect(), b = await connect();
    a.send({ type: 'create', track: 'canyon', vehicle: 'buggy' });
    b.send({ type: 'create', track: 'harbor', vehicle: 'bus' });
    const first = await a.next('joined'), second = await b.next('joined');
    expect(first.room.code).not.toBe(second.room.code);
    expect(first.room.track).toBe('canyon'); expect(second.room.track).toBe('harbor');
    a.send({ type: 'leave' }); a.send({ type: 'join', code: '000000', vehicle: 'buggy' });
    expect((await a.next('error')).message).toContain('Room not found');
  });
});
