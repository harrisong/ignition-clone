import { TRACKS, VEHICLES, type TrackId, type VehicleId } from './config';
import { aiInput, collideCars, createGrid, NO_INPUT, stepCar, type Car, type Input } from './physics';
import type { ClientMessage, HostMessage, RoomInfo } from './protocol';
import { Track } from './track';

export const validVehicle = (id: unknown): id is VehicleId => VEHICLES.some(vehicle => vehicle.id === id);
export const validTrack = (id: unknown): id is TrackId => TRACKS.some(track => track.id === id);

/** The room creator runs the only simulation; peers send controls, never car positions. */
export class OnlineRace {
  readonly room: RoomInfo;
  private track: Track;
  private cars: Car[] = [];
  private inputs: Input[] = [{ ...NO_INPUT }, { ...NO_INPUT }];
  private lastInput = [0, 0];
  private time = 0;
  private countdown = 3.3;
  private accumulator = 0;
  private tick = 0;

  constructor(code: string, track: TrackId, vehicle: VehicleId, private emit: (message: HostMessage, slot?: number) => void) {
    this.room = { code, track, host: 0, players: [{ slot: 0, vehicle }], phase: 'lobby', race: 0 };
    this.track = new Track(TRACKS.find(t => t.id === track)!);
  }

  info(): RoomInfo { return { ...this.room, players: this.room.players.map(player => ({ ...player })) }; }

  addGuest(vehicle: VehicleId) {
    if (this.room.players.length !== 1 || !validVehicle(vehicle)) return;
    this.room.players.push({ slot: 1, vehicle });
    this.emit({ type: 'joined', slot: 1, room: this.info() }, 1);
    this.start();
  }

  removeGuest() {
    this.room.players = this.room.players.filter(player => player.slot === 0);
    this.room.phase = 'lobby'; this.cars = []; this.accumulator = 0;
    this.inputs = [{ ...NO_INPUT }, { ...NO_INPUT }];
    this.emit({ type: 'room', room: this.info(), notice: 'Your teammate disconnected. They can rejoin with the same room code.' });
  }

  handle(slot: number, message: ClientMessage, now: number) {
    const player = this.room.players.find(p => p.slot === slot);
    if (!player || !message || typeof message !== 'object') return;
    if (message.type === 'configure' && this.room.phase === 'lobby') {
      if (validVehicle(message.vehicle)) player.vehicle = message.vehicle;
      if (slot === 0 && validTrack(message.track)) {
        this.room.track = message.track;
        this.track = new Track(TRACKS.find(t => t.id === message.track)!);
      }
      this.emit({ type: 'room', room: this.info() });
    } else if (message.type === 'start' && slot === 0) this.start();
    else if (message.type === 'input' && message.input && typeof message.input === 'object') {
      const input = message.input;
      this.inputs[slot] = {
        throttle: Number.isFinite(input.throttle) ? Math.max(-1, Math.min(1, input.throttle)) : 0,
        steer: Number.isFinite(input.steer) ? Math.max(-1, Math.min(1, input.steer)) : 0,
        brake: input.brake === true, boost: input.boost === true,
      };
      this.lastInput[slot] = now;
    } else if (message.type === 'respawn' && this.room.phase === 'racing') this.cars[slot + 4]?.respawn(this.track);
  }

  private start() {
    if (this.room.players.length !== 2 || !['lobby', 'finished'].includes(this.room.phase)) return;
    const [host, guest] = this.room.players.map(player => VEHICLES.find(vehicle => vehicle.id === player.vehicle)!);
    this.cars = createGrid(this.track, host, guest);
    this.time = 0; this.countdown = 3.3; this.accumulator = 0; this.tick = 0;
    this.inputs = [{ ...NO_INPUT }, { ...NO_INPUT }]; this.lastInput = [0, 0];
    this.room.phase = 'countdown'; this.room.race++;
    this.emit({ type: 'room', room: this.info() });
  }

  advance(delta: number, now: number) {
    if (this.room.phase === 'lobby') return;
    const dt = 1 / 60;
    this.accumulator += Math.min(delta, 0.25);
    while (this.accumulator >= dt) {
      if (this.room.phase === 'countdown') {
        this.countdown -= dt;
        if (this.countdown <= 0) this.room.phase = 'racing';
      } else if (this.room.phase === 'racing') {
        this.time += dt;
        this.cars.forEach((car, index) => {
          const slot = index - 4;
          const input = slot >= 0 ? now - this.lastInput[slot] < 1000 ? this.inputs[slot] : NO_INPUT : aiInput(car, this.track);
          stepCar(car, input, this.track, dt, this.time);
        });
        collideCars(this.cars);
        if ((this.cars[4].finished && this.cars[5].finished) || this.time >= 300) this.room.phase = 'finished';
      }
      // 60 Hz physics, 20 Hz snapshots. Copy arrays so a later tick cannot mutate a queued packet.
      if (this.tick++ % 3 === 0) this.emit({ type: 'state', race: this.room.race, phase: this.room.phase, time: this.time, countdown: this.countdown,
        cars: this.cars.map(car => ({ x: car.x, z: car.z, heading: car.heading, vx: car.vx, vz: car.vz, speed: car.speed, roadHeight: car.roadHeight,
          boost: car.boost, boosting: car.boosting, drifting: car.drifting, offRoad: car.offRoad,
          progress: car.progress, totalProgress: car.totalProgress, lap: car.lap, finished: car.finished,
          finishTime: car.finishTime, bestLap: Number.isFinite(car.bestLap) ? car.bestLap : null, lapTimes: [...car.lapTimes] })) });
      this.accumulator -= dt;
    }
  }
}
