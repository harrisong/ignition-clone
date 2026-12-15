import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HostMessage } from './protocol';

// Exercise the complete two-client protocol with a deterministic data-channel transport.
// Browser smoke testing covers Trystero's actual public signaling and WebRTC connection.
const wire = vi.hoisted(() => {
  type Handler = (message: any, context: { peerId: string }) => void;
  const rooms: any[] = [];
  let nextId = 0;
  const joinRoom = vi.fn((config: any, code: string) => {
    const actions = new Map<string, Handler>();
    const peer = { id: String(++nextId), code, config, actions, left: false, ready: Promise.resolve(),
      joined: (_context: { peerId: string }) => {}, departed: (_context: { peerId: string }) => {}, error: (_error: any) => {},
      makeAction(name: string) {
        return {
          onReceive: () => () => {},
          onMessage: (handler: Handler) => { actions.set(name, handler); return () => actions.delete(name); },
          send: async (message: unknown, options: { target: string }) => {
            const target = rooms.find(room => room.id === options.target && !room.left && room.code === code);
            if (!target || peer.left) throw new Error('Disconnected');
            const copy = JSON.parse(JSON.stringify(message));
            queueMicrotask(() => { if (!target.left) target.actions.get(name)?.(copy, { peerId: peer.id }); });
          },
        };
      },
      onPeerJoin(handler: (context: { peerId: string }) => void) { peer.joined = handler; },
      onPeerLeave(handler: (context: { peerId: string }) => void) { peer.departed = handler; },
      onError(handler: (error: any) => void) { peer.error = handler; },
      async leave() {
        peer.left = true;
        rooms.filter(room => !room.left && room.code === code).forEach(room => queueMicrotask(() => room.departed({ peerId: peer.id })));
      },
    };
    const others = rooms.filter(room => !room.left && room.code === code);
    rooms.push(peer);
    queueMicrotask(() => others.forEach(other => {
      if (!peer.left && !other.left) { peer.joined({ peerId: other.id }); other.joined({ peerId: peer.id }); }
    }));
    return peer;
  });
  return { rooms, joinRoom };
});
vi.mock('trystero', () => ({ joinRoom: wire.joinRoom }));

import { Multiplayer } from './network';

const peers: Multiplayer[] = [];
function driver() {
  const network = new Multiplayer(); peers.push(network);
  const messages: HostMessage[] = [];
  network.onMessage = message => messages.push(message);
  const disconnect = vi.fn(); network.onDisconnect = disconnect;
  const last = <T extends HostMessage['type']>(type: T) => messages.filter((message): message is Extract<HostMessage, { type: T }> => message.type === type).at(-1)!;
  return { network, messages, last, disconnect };
}
async function pair() {
  const host = driver(), guest = driver();
  await host.network.connect({ type: 'create', track: 'alpine', vehicle: 'buggy' });
  const code = host.last('joined').room.code;
  await guest.network.connect({ type: 'join', code: ` ${code.toLowerCase()} `, vehicle: 'police' });
  return { host, guest, code };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'performance'] });
  vi.stubGlobal('RTCPeerConnection', class {});
  wire.rooms.length = 0; wire.joinRoom.mockClear();
});
afterEach(async () => {
  peers.splice(0).forEach(peer => peer.leave());
  await vi.advanceTimersByTimeAsync(0);
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs();
});

describe('Trystero co-op rooms', () => {
  it('auto-starts two drivers and synchronizes host physics and both controls', async () => {
    const { host, guest, code } = await pair();
    await vi.advanceTimersByTimeAsync(3400);
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(guest.last('joined').slot).toBe(1);
    expect(host.last('room').room.players.map(player => player.vehicle)).toEqual(['buggy', 'police']);
    expect(host.last('state').phase).toBe('racing');
    const start = host.last('state');
    host.network.send({ type: 'input', input: { throttle: 1, steer: 0, brake: false, boost: true } });
    guest.network.send({ type: 'input', input: { throttle: 1, steer: 0, brake: false, boost: true } });
    await vi.advanceTimersByTimeAsync(700);
    const moving = host.last('state');
    expect(moving.cars[4].speed).toBeGreaterThan(4);
    expect(moving.cars[5].speed).toBeGreaterThan(4);
    expect(moving.cars[5].boost).toBeLessThan(1);
    expect(moving.cars[4].x).not.toBe(start.cars[4].x);
    expect(guest.last('state')).toEqual(moving);
    expect(wire.joinRoom.mock.calls[0][0]).toMatchObject({ identity: 'none' });
  });

  it('enforces two seats and host-only authority without disrupting the race', async () => {
    const { host, guest, code } = await pair();
    const stranger = driver();
    await expect(stranger.network.connect({ type: 'join', code, vehicle: 'bus' })).rejects.toThrow('two drivers');
    guest.network.send({ type: 'configure', track: 'harbor' });
    guest.network.send({ type: 'start' });
    // A guest cannot publish authoritative room changes on the host's channel.
    await wire.rooms[1].makeAction('race').send({ type: 'room', room: { ...host.last('room').room, track: 'harbor' } }, { target: wire.rooms[0].id });
    await vi.advanceTimersByTimeAsync(100);
    expect(host.last('room').room).toMatchObject({ track: 'alpine', race: 1, phase: 'countdown' });
    expect(host.last('room').room.players).toHaveLength(2);
    expect(host.disconnect).not.toHaveBeenCalled();
  });

  it('returns the host to the lobby and starts a fresh race when a guest rejoins', async () => {
    const { host, guest, code } = await pair();
    await vi.advanceTimersByTimeAsync(3500);
    guest.network.leave();
    await vi.advanceTimersByTimeAsync(0);
    expect(host.last('room').room).toMatchObject({ phase: 'lobby', code });
    expect(host.last('room').room.players).toHaveLength(1);
    host.network.send({ type: 'configure', track: 'harbor' });
    await guest.network.connect({ type: 'join', code, vehicle: 'bus' });
    await vi.advanceTimersByTimeAsync(100);
    expect(guest.last('room').room).toMatchObject({ phase: 'countdown', race: 2, track: 'harbor' });
    expect(guest.last('state').time).toBe(0);
    expect(guest.last('state').cars[5].speed).toBe(0);
  });

  it('reports host departure and releases connections and simulation timers', async () => {
    const { host, guest } = await pair();
    host.network.leave();
    await vi.advanceTimersByTimeAsync(0);
    expect(guest.disconnect).toHaveBeenCalledWith(expect.stringContaining('host disconnected'));
    expect(wire.rooms.every(room => room.left)).toBe(true);
    const count = host.messages.length;
    await vi.advanceTimersByTimeAsync(2000);
    expect(host.messages).toHaveLength(count);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('times out missing rooms, cancels pending joins, and can immediately retry', async () => {
    const guest = driver();
    const timeout = expect(guest.network.connect({ type: 'join', code: 'ABC234', vehicle: 'buggy' })).rejects.toThrow('Could not reach the room');
    await vi.advanceTimersByTimeAsync(30001); await timeout;
    const pending = expect(guest.network.connect({ type: 'join', code: 'ABC234', vehicle: 'buggy' })).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(0);
    guest.network.leave(); await pending;
    await guest.network.connect({ type: 'create', track: 'canyon', vehicle: 'bus' });
    expect(guest.last('joined').slot).toBe(0);
    expect(wire.rooms.filter(room => !room.left)).toHaveLength(1);
  });

  it('loads fresh TURN credentials and aborts credential loading on cancellation', async () => {
    const servers = [{ urls: 'turns:relay.example:443', username: 'temporary-user', credential: 'temporary-password' }];
    vi.stubEnv('VITE_TURN_CREDENTIALS_URL', 'https://relay.example/credentials');
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => servers }); vi.stubGlobal('fetch', fetch);
    const host = driver();
    await host.network.connect({ type: 'create', track: 'canyon', vehicle: 'bus' });
    expect(wire.joinRoom.mock.calls.at(-1)?.[0].turnConfig).toEqual(servers);
    fetch.mockImplementation((_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))));
    const pending = expect(host.network.connect({ type: 'join', code: 'ABC234', vehicle: 'buggy' })).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(0); host.network.leave(); await pending;
    expect(fetch.mock.calls.at(-1)?.[1].signal.aborted).toBe(true);
  });
});
