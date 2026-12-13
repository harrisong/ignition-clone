import express from 'express';
import { createServer } from 'node:http';
import { randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { TRACKS, VEHICLES, type TrackId, type VehicleId } from '../src/config.ts';
import { Track } from '../src/track.ts';
import { aiInput, collideCars, createGrid, NO_INPUT, stepCar, type Car, type Input } from '../src/physics.ts';
import type { ClientMessage, RacePhase, RoomInfo, ServerMessage } from '../src/protocol.ts';

interface Client { socket: WebSocket; room?: Room; slot: number; vehicle: VehicleId; input: Input; lastInput: number; alive: boolean; }
interface Room { code: string; track: Track; host: number; players: Map<number, Client>; phase: RacePhase; cars: Car[]; time: number; countdown: number; }

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048 });
const rooms = new Map<string, Room>();
const clients = new Set<Client>();
app.get('/health', (_req, res) => res.json({ status: 'ok', rooms: rooms.size }));
app.use(express.static(fileURLToPath(new URL('../dist', import.meta.url))));
app.get('/', (_req, res) => res.status(503).send('Run npm run build first, or open the Vite development server on port 5173.'));

function send(client: Client, message: ServerMessage) {
  if (client.socket.readyState === WebSocket.OPEN && client.socket.bufferedAmount < 256 * 1024) client.socket.send(JSON.stringify(message));
}
function broadcast(room: Room, message: ServerMessage) { room.players.forEach(client => send(client, message)); }
function roomInfo(room: Room): RoomInfo {
  return { code: room.code, track: room.track.definition.id, host: room.host,
    players: [...room.players.values()].map(p => ({ slot: p.slot, vehicle: p.vehicle })), phase: room.phase };
}
function updateRoom(room: Room, notice?: string) { broadcast(room, { type: 'room', room: roomInfo(room), notice }); }
function leave(client: Client) {
  const room = client.room; if (!room) return;
  room.players.delete(client.slot); client.room = undefined; client.input = { ...NO_INPUT };
  if (!room.players.size) { rooms.delete(room.code); return; }
  room.host = room.players.keys().next().value!;
  room.phase = 'lobby'; room.cars = [];
  updateRoom(room, 'Your teammate disconnected. The room is open for them to rejoin.');
}
function validVehicle(id: unknown): id is VehicleId { return VEHICLES.some(v => v.id === id); }
function validTrack(id: unknown): id is TrackId { return TRACKS.some(t => t.id === id); }
function start(room: Room) {
  room.cars = createGrid(room.track, VEHICLES.find(v => v.id === room.players.get(0)!.vehicle)!, VEHICLES.find(v => v.id === room.players.get(1)!.vehicle)!);
  room.time = 0; room.countdown = 3.3; room.phase = 'countdown';
  room.players.forEach(p => { p.input = { ...NO_INPUT }; });
  updateRoom(room);
}

wss.on('connection', socket => {
  const client: Client = { socket, slot: 0, vehicle: 'buggy', input: { ...NO_INPUT }, lastInput: 0, alive: true };
  clients.add(client);
  socket.on('pong', () => { client.alive = true; });
  socket.on('message', raw => {
    let data: ClientMessage;
    try { data = JSON.parse(raw.toString()); } catch { send(client, { type: 'error', message: 'Invalid message.' }); return; }
    if (!data || typeof data !== 'object') return;
    if (data.type === 'create') {
      if (!validVehicle(data.vehicle) || !validTrack(data.track)) return;
      if (rooms.size >= 200) { send(client, { type: 'error', message: 'The server is full. Please try again later.' }); return; }
      leave(client);
      let code: string;
      do { code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join(''); } while (rooms.has(code));
      const room: Room = { code, track: new Track(TRACKS.find(t => t.id === data.track)!), host: 0, players: new Map(), phase: 'lobby', cars: [], time: 0, countdown: 3.3 };
      client.slot = 0; client.vehicle = data.vehicle; client.room = room; room.players.set(0, client); rooms.set(code, room);
      send(client, { type: 'joined', slot: 0, room: roomInfo(room) });
    } else if (data.type === 'join') {
      if (typeof data.code !== 'string' || !validVehicle(data.vehicle)) return;
      const room = rooms.get(data.code.toUpperCase().trim());
      if (!room) { send(client, { type: 'error', message: 'Room not found. Double-check the code with your teammate.' }); return; }
      if (client.room === room) return;
      if (room.players.size >= 2) { send(client, { type: 'error', message: 'This room already has two drivers.' }); return; }
      leave(client); client.room = room; client.slot = room.players.has(0) ? 1 : 0; client.vehicle = data.vehicle;
      room.players.set(client.slot, client);
      send(client, { type: 'joined', slot: client.slot, room: roomInfo(room) }); updateRoom(room);
    } else if (data.type === 'leave') leave(client);
    else if (client.room) {
      const room = client.room;
      if (data.type === 'configure' && room.phase === 'lobby') {
        if (validVehicle(data.vehicle)) client.vehicle = data.vehicle;
        if (validTrack(data.track) && client.slot === room.host) room.track = new Track(TRACKS.find(t => t.id === data.track)!);
        updateRoom(room);
      } else if (data.type === 'start' && client.slot === room.host && room.players.size === 2 && (room.phase === 'lobby' || room.phase === 'finished')) start(room);
      else if (data.type === 'input' && data.input && typeof data.input === 'object') {
        const input = data.input;
        client.input = { throttle: Number.isFinite(input.throttle) ? Math.max(-1, Math.min(1, input.throttle)) : 0,
          steer: Number.isFinite(input.steer) ? Math.max(-1, Math.min(1, input.steer)) : 0,
          brake: input.brake === true, boost: input.boost === true };
        client.lastInput = performance.now();
      } else if (data.type === 'respawn' && room.phase === 'racing') room.cars[client.slot + 4]?.respawn(room.track);
    }
  });
  socket.on('close', () => { leave(client); clients.delete(client); });
  socket.on('error', () => socket.close());
});

let tick = 0, lastTick = performance.now(), pendingTime = 0;
setInterval(() => {
  const dt = 1 / 60;
  const now = performance.now();
  pendingTime += Math.min((now - lastTick) / 1000, 0.25);
  lastTick = now;
  while (pendingTime >= dt) {
    rooms.forEach(room => {
      if (room.phase === 'countdown') {
        room.countdown -= dt;
        if (room.countdown <= 0) room.phase = 'racing';
      } else if (room.phase === 'racing') {
        room.time += dt;
        room.cars.forEach((car, i) => {
          const client = room.players.get(i - 4);
          const input = client ? now - client.lastInput < 1000 ? client.input : NO_INPUT : aiInput(car, room.track);
          stepCar(car, input, room.track, dt, room.time);
        });
        collideCars(room.cars);
        if ((room.cars[4].finished && room.cars[5].finished) || room.time >= 300) room.phase = 'finished';
      }
      if (tick % 3 === 0 && room.phase !== 'lobby') broadcast(room, { type: 'state', phase: room.phase, time: room.time, countdown: room.countdown,
        cars: room.cars.map(car => ({ x: car.x, z: car.z, heading: car.heading, vx: car.vx, vz: car.vz, speed: car.speed, boost: car.boost, boosting: car.boosting,
          drifting: car.drifting, offRoad: car.offRoad, progress: car.progress, totalProgress: car.totalProgress,
          lap: car.lap, finished: car.finished, finishTime: car.finishTime, bestLap: Number.isFinite(car.bestLap) ? car.bestLap : null, lapTimes: car.lapTimes })) });
    });
    tick++;
    pendingTime -= dt;
  }
}, 1000 / 60);

setInterval(() => {
  clients.forEach(client => {
    if (!client.alive) { client.socket.terminate(); return; }
    client.alive = false; client.socket.ping();
  });
}, 15000).unref();

const port = Number(process.env.PORT || 3001);
server.listen(port, '0.0.0.0', () => console.log(`Ignition server listening on http://0.0.0.0:${(server.address() as { port: number }).port}`));
