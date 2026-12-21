import { joinRoom, type MessageAction, type Room, type TurnServerConfig } from 'trystero';
import { OnlineRace, validTrack, validVehicle } from './online-race';
import type { ClientMessage, ConnectRequest, HostMessage, RoomInfo } from './protocol';

type Command = ClientMessage | Extract<ConnectRequest, { type: 'join' }>;
const APP_ID = import.meta.env.VITE_TRYSTERO_APP_ID || 'tplaw/ignition-recharged/webrtc-v4';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const cancelled = () => new DOMException('Connection cancelled.', 'AbortError');

function validRoom(room: RoomInfo): boolean {
  return !!room && /^[A-Z2-9]{6}$/.test(room.code) && validTrack(room.track) && room.host === 0
    && Number.isInteger(room.race) && room.race >= 0 && ['lobby', 'countdown', 'racing', 'finished'].includes(room.phase)
    && Array.isArray(room.players) && room.players.length >= 1 && room.players.length <= 2
    && room.players.every((player, index) => !!player && player.slot === index && validVehicle(player.vehicle));
}

function validUpdate(message: HostMessage): boolean {
  if (!message || typeof message !== 'object') return false;
  if (message.type === 'error') return typeof message.message === 'string';
  if (message.type === 'joined' || message.type === 'room') return validRoom(message.room)
    && (message.type !== 'room' || message.notice === undefined || typeof message.notice === 'string');
  return message.type === 'state' && Number.isInteger(message.race) && Number.isFinite(message.time) && Number.isFinite(message.countdown)
    && ['countdown', 'racing', 'finished'].includes(message.phase) && Array.isArray(message.cars) && message.cars.length === 6
    && message.cars.every(car => car && [car.x, car.z, car.roadHeight, car.heading, car.vx, car.vz, car.speed, car.boost, car.progress, car.totalProgress, car.lap, car.finishTime].every(Number.isFinite)
      && [car.boosting, car.drifting, car.offRoad, car.finished].every(value => typeof value === 'boolean')
      && (car.bestLap === null || Number.isFinite(car.bestLap)) && Array.isArray(car.lapTimes) && car.lapTimes.length <= 3 && car.lapTimes.every(Number.isFinite));
}

async function turnServers(signal: AbortSignal): Promise<TurnServerConfig[] | undefined> {
  const endpoint = import.meta.env.VITE_TURN_CREDENTIALS_URL;
  const configured = import.meta.env.VITE_TURN_SERVERS;
  if (!endpoint && !configured) return undefined;
  let value: unknown;
  if (endpoint) {
    const response = await fetch(endpoint, { signal, cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load the internet relay configuration. Please try again.');
    value = await response.json();
  } else {
    try { value = JSON.parse(configured); }
    catch { throw new Error('VITE_TURN_SERVERS must be a JSON array of TURN servers.'); }
  }
  if (!Array.isArray(value) || !value.every(server => server && (typeof server.urls === 'string'
    || (Array.isArray(server.urls) && server.urls.length && server.urls.every((url: unknown) => typeof url === 'string')))
    && typeof server.username === 'string' && typeof server.credential === 'string')) {
    throw new Error('Invalid TURN configuration. Expected servers with urls, username, and credential.');
  }
  return value;
}

export class Multiplayer {
  private transport?: Room;
  private commands?: MessageAction<Command>;
  private updates?: MessageAction<HostMessage>;
  private race?: OnlineRace;
  private hostId?: string;
  private guestId?: string;
  private generation = 0;
  private closing: Promise<void> = Promise.resolve();
  private abort?: AbortController;
  private pending?: { resolve: () => void; reject: (error: Error) => void };
  private deadline?: ReturnType<typeof setTimeout>;
  private ticker?: ReturnType<typeof setInterval>;
  private stateInFlight = false;
  private inputInFlight = false;
  onMessage: (message: HostMessage) => void = () => {};
  onStatus: (message: string) => void = () => {};
  onDisconnect: (reason: string) => void = () => {};

  connect(request: ConnectRequest): Promise<void> {
    this.leave();
    const generation = this.generation;
    return new Promise<void>((resolve, reject) => {
      this.pending = { resolve, reject };
      this.abort = new AbortController();
      this.deadline = setTimeout(() => this.fail(new Error('Could not reach the room. Check the code, keep the host’s tab open, and try again. A restricted network may need a TURN relay.')), 30000);
      void this.open(request, generation, this.abort.signal).catch(error => {
        if (generation === this.generation) this.fail(error instanceof Error ? error : new Error(String(error)));
      });
    });
  }

  private async open(request: ConnectRequest, generation: number, signal: AbortSignal) {
    await this.closing;
    if (signal.aborted) return;
    if (typeof RTCPeerConnection === 'undefined' || !globalThis.crypto?.subtle) {
      throw new Error('Online play needs a WebRTC-capable browser on HTTPS (or localhost).');
    }
    if (!validVehicle(request.vehicle) || (request.type === 'create' && !validTrack(request.track))) throw new Error('Choose a valid track and vehicle.');
    const code = request.type === 'create'
      ? Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('')
      : request.code.trim().toUpperCase();
    if (!/^[A-Z2-9]{6}$/.test(code)) throw new Error('Enter the six-character room code from your teammate.');
    this.onStatus(request.type === 'create' ? 'OPENING YOUR ROOM…' : 'FINDING YOUR TEAMMATE…');
    const turnConfig = await turnServers(signal);
    if (signal.aborted) return;
    const transport = this.transport = joinRoom({ appId: APP_ID, identity: 'none', turnConfig, maxReceiveBytes: 64 * 1024 }, code);
    const active = () => this.transport === transport && this.generation === generation;
    const commands = this.commands = transport.makeAction<Command>('controls');
    const updates = this.updates = transport.makeAction<HostMessage>('race');
    commands.onReceive(({ byteLength }) => byteLength <= 2048);
    updates.onReceive(({ byteLength }) => byteLength <= 16 * 1024);
    if (request.type === 'create') this.race = new OnlineRace(code, request.track, request.vehicle, (message, slot) => this.publish(message, slot));

    commands.onMessage((message, { peerId }) => {
      if (!active() || !this.race || !message || typeof message !== 'object') return;
      if (message.type === 'join' && message.code === code && validVehicle(message.vehicle)) {
        if (this.guestId === peerId) return;
        if (this.guestId) {
          void updates.send({ type: 'error', message: 'This room already has two drivers.' }, { target: peerId }).catch(() => {});
          return;
        }
        this.guestId = peerId;
        this.race.addGuest(message.vehicle);
      } else if (peerId === this.guestId) {
        if (message.type === 'leave') this.peerLeft(peerId);
        else this.race.handle(1, message as ClientMessage, performance.now());
      }
    });
    updates.onMessage((message, { peerId }) => {
      if (!active() || this.race || !validUpdate(message)) return;
      if (!this.hostId && this.pending) {
        if (message.type === 'error') { this.fail(new Error(message.message)); return; }
        if (message.type !== 'joined' || message.slot !== 1 || message.room.code !== code || message.room.players.length !== 2) return;
        this.hostId = peerId;
        this.complete();
      }
      if (peerId !== this.hostId) return;
      if ((message.type === 'room' || message.type === 'joined') && message.room.code !== code) return;
      this.onMessage(message);
    });
    transport.onPeerJoin(({ peerId }) => {
      if (!active() || request.type !== 'join' || this.hostId) return;
      this.onStatus('WEBRTC CONNECTED. JOINING THE RACE…');
      void commands.send({ type: 'join', code, vehicle: request.vehicle }, { target: peerId }).catch(() => {});
    }, { replay: true });
    transport.onPeerLeave(({ peerId }) => { if (active()) this.peerLeft(peerId); });
    transport.onError(error => {
      if (!active()) return;
      if (error.code === 'identity-failed' || error.code === 'relay-failed') {
        if (this.pending) this.fail(new Error('Could not connect to the room discovery service. Check your internet connection and try again.'));
        else this.onStatus('Room discovery is unavailable. Check your internet connection.');
      } else if (error.code === 'peer-connect-failed' && this.pending) {
        this.onStatus('Trying to connect through your network… A restricted network may need a TURN relay.');
      }
    });
    await transport.ready;
    if (!active()) return;
    if (this.race) {
      this.onMessage({ type: 'joined', slot: 0, room: this.race.info() });
      this.complete();
      let lastTick = performance.now();
      this.ticker = setInterval(() => {
        const now = performance.now();
        this.race?.advance((now - lastTick) / 1000, now); lastTick = now;
      }, 1000 / 60);
    }
  }

  private complete() {
    clearTimeout(this.deadline); this.deadline = undefined;
    const pending = this.pending; this.pending = undefined; pending?.resolve();
  }

  private fail(error: Error) {
    const pending = this.pending; this.pending = undefined;
    this.leave();
    if (pending) pending.reject(error);
    else this.onDisconnect(error.message);
  }

  private peerLeft(peerId: string) {
    if (this.race && peerId === this.guestId) {
      this.guestId = undefined;
      this.race.removeGuest();
    } else if (peerId === this.hostId) this.fail(new Error('The host disconnected. Ask them to create a new room and send you an invite.'));
  }

  private publish(message: HostMessage, slot?: number) {
    if (slot !== 1) this.onMessage(message);
    if (slot === 0 || !this.guestId || !this.updates) return;
    // Do not queue obsolete snapshots behind a slow data channel.
    if (message.type === 'state' && this.stateInFlight) return;
    const generation = this.generation, peerId = this.guestId;
    if (message.type === 'state') this.stateInFlight = true;
    void this.updates.send(message, { target: peerId }).catch(() => {
      if (generation === this.generation) this.peerLeft(peerId);
    }).finally(() => {
      if (generation === this.generation && message.type === 'state') this.stateInFlight = false;
    });
  }

  send(message: ClientMessage) {
    if (message.type === 'leave') { this.leave(); return; }
    if (this.race) { this.race.handle(0, message, performance.now()); return; }
    if (!this.commands || !this.hostId || (message.type === 'input' && this.inputInFlight)) return;
    const generation = this.generation, peerId = this.hostId;
    if (message.type === 'input') this.inputInFlight = true;
    void this.commands.send(message, { target: peerId }).catch(() => {
      if (generation === this.generation) this.peerLeft(peerId);
    }).finally(() => {
      if (generation === this.generation && message.type === 'input') this.inputInFlight = false;
    });
  }

  leave() {
    this.generation++;
    clearTimeout(this.deadline); clearInterval(this.ticker);
    this.deadline = this.ticker = undefined;
    this.abort?.abort(); this.abort = undefined;
    const pending = this.pending; this.pending = undefined; pending?.reject(cancelled());
    const transport = this.transport; this.transport = undefined;
    this.commands = undefined; this.updates = undefined; this.race = undefined;
    this.hostId = this.guestId = undefined;
    this.stateInFlight = this.inputInFlight = false;
    if (transport) this.closing = this.closing.then(() => transport.leave()).catch(() => {});
  }
}
