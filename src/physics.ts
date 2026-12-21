import { CROSSINGS, LAPS, TRACKS, VEHICLES, surfaceAt, type Vehicle } from './config';
import { Track } from './track';

export interface Input { throttle: number; steer: number; brake: boolean; boost: boolean; }
export const NO_INPUT: Input = { throttle: 0, steer: 0, brake: false, boost: false };
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
export const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export class Car {
  x = 0; z = 0; heading = 0; vx = 0; vz = 0; speed = 0;
  roadHeight = 0;
  verticalSpeed = 0; previousHeight = 0;
  impactUntil = 0;
  recoveryTime = 0;
  previousX = 0; previousZ = 0; previousHeading = 0;

  rememberPose() { this.previousX = this.x; this.previousZ = this.z; this.previousHeading = this.heading; this.previousHeight=this.roadHeight; }
  boost = 1; boosting = false; drifting = false; offRoad = false;
  progress = 0; totalProgress = 0; lap = 1; finished = false; finishTime = 0;
  checkpoint = 0; lastProgress = 0; lapStart = 0; bestLap = Infinity;
  lapTimes: number[] = [];
  readonly lane: number;

  constructor(public vehicle: Vehicle, public grid: number, public isPlayer = false) {
    this.lane = grid % 2 === 0 ? -3.6 : 3.6;
  }

  reset(track: Track) {
    const t = 1 - (12 + Math.floor(this.grid / 2) * 9) / track.length;
    const p = track.at(t);
    this.x = p.x - p.tz * this.lane;
    this.z = p.z + p.tx * this.lane;
    this.heading = Math.atan2(p.tx, p.tz);
    this.roadHeight = p.y;
    this.verticalSpeed=0;
    this.vx = this.vz = this.speed = 0;
    this.boost = 1; this.boosting = this.drifting = this.offRoad = false;
    this.progress = this.lastProgress = t;
    this.totalProgress = t - 1;
    this.lap = 1; this.checkpoint = -1; this.finished = false;
    this.finishTime = this.lapStart = 0;
    this.lapTimes = []; this.bestLap = Infinity;
    this.impactUntil = 0;
    this.recoveryTime = 0;
    this.rememberPose();
  }

  respawn(track: Track) {
    const p = track.at(this.progress, track.nearest(this.x, this.z, this.progress).branch);
    this.x = p.x; this.z = p.z;
    this.roadHeight = p.y;
    this.verticalSpeed=0;
    this.recoveryTime=0;
    this.heading = Math.atan2(p.tx, p.tz);
    this.vx = this.vz = this.speed = 0;
    this.boost = Math.max(0, this.boost - 0.12);
    this.rememberPose();
  }
}

export function aiInput(car: Car, track: Track): Input {
  const near = track.nearest(car.x, car.z, car.progress);
  const lookAhead = 9 + Math.abs(car.speed) * 0.37;
  const next = near.progress + lookAhead / track.length;
  const fork = near.branch ?? (car.grid % 3 === 0 ? track.branches.find(b => near.progress < b.start && next >= b.start) : undefined);
  const target = track.at(next, fork);
  const lane = car.lane * 0.65;
  const desired = Math.atan2(target.x - target.tz * lane - car.x, target.z + target.tx * lane - car.z);
  const error = angleDelta(desired, car.heading);
  const bend = Math.abs(angleDelta(Math.atan2(target.tx, target.tz), Math.atan2(near.tx, near.tz)));
  const targetSpeed = (car.vehicle.speed * (0.81 + car.grid * 0.013)) / (1 + bend * 0.9);
  return {
    throttle: car.speed > targetSpeed + 3 ? -0.35 : car.speed < targetSpeed ? 1 : 0.25,
    steer: clamp(-error * 1.65, -1, 1), brake: false,
    boost: car.boost > 0.55 && Math.abs(error) < 0.09 && bend < 0.12 && car.speed > 25,
  };
}

export function updateProgress(car: Car, progress: number, time: number) {
  let delta = progress - car.lastProgress;
  if (delta > 0.5) delta -= 1;
  if (delta < -0.5) delta += 1;
  // Reject teleports; checkpoints require driving every quarter in order.
  if (Math.abs(delta) > 0.08) return;
  if (car.checkpoint === -1 && car.lastProgress > 0.85 && progress < 0.15 && delta > 0) {
    car.checkpoint = 0;
  } else if (delta > 0 && car.checkpoint >= 0 && car.checkpoint < 3 && progress >= (car.checkpoint + 1) / 4 && progress < (car.checkpoint + 1) / 4 + 0.1) {
    car.checkpoint++;
  } else if (car.checkpoint === 3 && car.lastProgress > 0.85 && progress < 0.15 && delta > 0) {
    const lapTime = time - car.lapStart;
    car.lapTimes.push(lapTime);
    car.bestLap = Math.min(car.bestLap, lapTime);
    car.lapStart = time;
    car.lap++;
    car.checkpoint = 0;
    if (car.lap > LAPS) { car.finished = true; car.finishTime = time; }
  }
  car.totalProgress += delta;
  car.progress = progress;
  car.lastProgress = progress;
}

export function stepCar(car: Car, input: Input, track: Track, dt: number, time: number) {
  car.rememberPose();
  if (car.finished) input = { ...NO_INPUT, throttle: 0 };
  const near = track.nearest(car.x, car.z, car.progress);
  car.offRoad = !near.onRoad || car.roadHeight < near.y-2;
  const forwardX = Math.sin(car.heading), forwardZ = Math.cos(car.heading);
  const crossing = track.crossing, hazard = CROSSINGS[track.definition.id];
  const dx = car.x - crossing.x, dz = car.z - crossing.z;
  if (!car.finished && time >= car.impactUntil && Math.abs(car.roadHeight - crossing.y) < 4 &&
    Math.abs(dx * crossing.tx + dz * crossing.tz) < hazard.width / 2 + 1.4 &&
    Math.abs(-dx * crossing.tz + dz * crossing.tx - track.crossingOffset(time)) < hazard.length / 2 + 1.4) {
    car.impactUntil = time + 0.78; car.vx = car.vz = car.speed = 0; car.boosting = car.drifting = false;
  }
  if (time < car.impactUntil) input=NO_INPUT;
  const forwardSpeed = car.vx * forwardX + car.vz * forwardZ;
  car.boosting = input.boost && car.boost > 0.015 && forwardSpeed > 3 && input.throttle > 0;
  car.boost = clamp(car.boost + (car.boosting ? -0.6 : 1 / car.vehicle.recharge) * dt, 0, 1);
  const maxSpeed = (car.boosting ? car.vehicle.turboSpeed : car.vehicle.speed) * (car.offRoad ? 0.48 : 1);
  let acceleration = input.throttle * car.vehicle.acceleration * (car.boosting ? 2.6 : 1);
  if (input.throttle < 0 && forwardSpeed > 1) acceleration *= 2.4;
  if (input.throttle < 0 && forwardSpeed < -12) acceleration = 0;
  const drag = 0.32 + (car.offRoad ? 1.4 : 0) + (input.brake ? 0.8 : 0);
  acceleration -= forwardSpeed * drag;
  if (acceleration > 0) acceleration = Math.min(acceleration, Math.max(0, maxSpeed - forwardSpeed) / dt);
  if (forwardSpeed > maxSpeed) acceleration -= (forwardSpeed - maxSpeed) * 5;
  car.vx += forwardX * acceleration * dt;
  car.vz += forwardZ * acceleration * dt;
  car.drifting = input.brake && Math.abs(forwardSpeed) > 10;
  const steering = car.vehicle.handling * clamp(Math.abs(forwardSpeed) / 15, 0, 1) * (car.drifting ? 1.35 : 1);
  car.heading -= input.steer * steering * dt * (forwardSpeed < -0.5 ? -1 : 1);
  const sideX = Math.cos(car.heading), sideZ = -Math.sin(car.heading);
  const slip = car.vx * sideX + car.vz * sideZ;
  const surface = surfaceAt(track.definition.id, near.progress);
  const surfaceGrip = surface === 'snow' ? 0.71 : surface === 'dirt' || surface === 'cinder' ? 0.84 : 1;
  const grip = 1 - Math.exp(-car.vehicle.grip * surfaceGrip * (car.drifting ? 0.27 : car.offRoad ? 0.5 : 1) * dt);
  car.vx -= sideX * slip * grip;
  car.vz -= sideZ * slip * grip;
  car.x += car.vx * dt; car.z += car.vz * dt;
  car.speed = car.vx * Math.sin(car.heading) + car.vz * Math.cos(car.heading);
  const next = track.nearest(car.x, car.z, car.progress);
  // Soft outer barrier keeps the action on the island.
  if (next.distance > next.width / 2 + 11) {
    const dx = (car.x - next.x) / next.distance, dz = (car.z - next.z) / next.distance;
    const overlap = next.distance - next.width / 2 - 11;
    car.x -= dx * overlap; car.z -= dz * overlap;
    const impact = car.vx * dx + car.vz * dz;
    if (impact > 0) { car.vx -= dx * impact * 1.45; car.vz -= dz * impact * 1.45; }
  }
  const travel=Math.hypot(car.x-car.previousX,car.z-car.previousZ);
  const climb=0.55+travel*Math.max(Math.abs(near.slope),Math.abs(next.slope));
  const floor=track.supportHeight(car.x,car.z,car.roadHeight+climb);
  car.verticalSpeed -= 33 * dt;
  const airborneHeight=car.roadHeight+car.verticalSpeed*dt;
  if(airborneHeight<=floor) car.verticalSpeed=clamp((floor-car.roadHeight)/dt,-24,22);
  car.roadHeight=Math.max(floor,airborneHeight);
  if(car.roadHeight < -5) { car.respawn(track); return; }
  if(car.roadHeight >= next.y-2) {
    car.recoveryTime=0;
    updateProgress(car,next.progress,time);
  } else if(car.roadHeight<=floor+0.1) {
    // Once stranded below the racing line, return to the last valid route
    // position. Landing on a different deck must never award a shortcut lap.
    car.recoveryTime+=dt;
    if(car.recoveryTime>=1.25) car.respawn(track);
  }
}

export function collideCars(cars: Car[]) {
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j];
    if (Math.abs(a.roadHeight - b.roadHeight) > 4) continue;
    const dx = b.x - a.x, dz = b.z - a.z, distance = Math.hypot(dx, dz);
    const radius = (a.vehicle.id === 'bus' ? 3.3 : 2.5) + (b.vehicle.id === 'bus' ? 3.3 : 2.5);
    if (distance >= radius || distance < 0.001) continue;
    const nx = dx / distance, nz = dz / distance, overlap = radius - distance;
    const total = a.vehicle.mass + b.vehicle.mass;
    a.x -= nx * overlap * b.vehicle.mass / total; a.z -= nz * overlap * b.vehicle.mass / total;
    b.x += nx * overlap * a.vehicle.mass / total; b.z += nz * overlap * a.vehicle.mass / total;
    const relative = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
    if (relative < 0) {
      const impulse = -1.35 * relative / (1 / a.vehicle.mass + 1 / b.vehicle.mass);
      a.vx -= impulse * nx / a.vehicle.mass; a.vz -= impulse * nz / a.vehicle.mass;
      b.vx += impulse * nx / b.vehicle.mass; b.vz += impulse * nz / b.vehicle.mass;
    }
  }
}

export function createGrid(track: Track, vehicle: Vehicle, secondVehicle?: Vehicle) {
  const rivals = VEHICLES.filter(v => v.id !== vehicle.id && v.id !== secondVehicle?.id);
  const offset = 2 * Math.max(0, TRACKS.findIndex(t => t.id === track.definition.id));
  let nextRival = offset;
  const cars = Array.from({ length: 6 }, (_, i) => {
    const player = i === 4 ? vehicle : i === 5 ? secondVehicle : undefined;
    return new Car(player ?? rivals[nextRival++ % rivals.length], i, !!player);
  });
  cars.forEach(car => car.reset(track));
  return cars;
}

export function raceOrder(cars: Car[]) {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
}
