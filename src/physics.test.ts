import { describe, expect, it } from 'vitest';
import { CROSSINGS, TRACKS, VEHICLES } from './config';
import { aiInput, Car, collideCars, createGrid, NO_INPUT, stepCar, updateProgress } from './physics';
import { Track } from './track';

describe('arcade racing simulation', () => {
  it('requires ordered checkpoints and a forward finish crossing to count a lap', () => {
    const car = new Car(VEHICLES[0], 0, true);
    car.reset(new Track(TRACKS[0]));
    updateProgress(car, 0.01, 1);
    expect(car.checkpoint).toBe(0);
    for (let i = 1; i <= 30; i++) updateProgress(car, (0.01 + i * 0.035) % 1, i + 1);
    expect(car.lap).toBe(2);
    expect(car.lapTimes).toHaveLength(1);
    const lap = car.lap;
    for (let i = 1; i <= 60; i++) updateProgress(car, ((0.06 - i * 0.035) % 1 + 1) % 1, 31 + i);
    expect(car.lap).toBe(lap);
  });

  it('does not count shortcut teleports or resets as race progress', () => {
    const track = new Track(TRACKS[0]), car = new Car(VEHICLES[0], 0, true);
    car.reset(track);
    updateProgress(car, 0.5, 1);
    expect(car.checkpoint).toBe(-1);
    expect(car.lap).toBe(1);
    const progress = car.totalProgress;
    car.x += 50; car.z += 50; car.respawn(track);
    expect(car.totalProgress).toBe(progress);
    expect(track.nearest(car.x, car.z).distance).toBeLessThan(1);
    expect(car.speed).toBe(0);
  });

  it('depletes nitro while boosting and recharges it when released', () => {
    const track = new Track(TRACKS[0]), car = new Car(VEHICLES[0], 0, true);
    car.reset(track); car.vx = Math.sin(car.heading) * 20; car.vz = Math.cos(car.heading) * 20;
    for (let i = 0; i < 30; i++) stepCar(car, { throttle: 1, steer: 0, brake: false, boost: true }, track, 1 / 60, i / 60);
    expect(car.boost).toBeLessThan(0.9);
    const boost = car.boost;
    for (let i = 0; i < 30; i++) stepCar(car, NO_INPUT, track, 1 / 60, i / 60);
    expect(car.boost).toBeGreaterThan(boost);
    expect(car.boost).toBeLessThanOrEqual(1);
  });

  it('keeps both decks of the Moosejaw crossing independent', () => {
    const track = new Track(TRACKS.find(t => t.id === 'falls')!);
    const crossing = track.samples.filter(p => Math.hypot(p.x - 60, p.z + 53) < 1.5);
    const upper = crossing.find(p => p.y > 25)!, lower = crossing.find(p => p.y < 4)!;
    expect(upper).toBeDefined(); expect(lower).toBeDefined();
    const cars = [upper, lower].map((p, i) => {
      const car = new Car(VEHICLES[i], i);
      car.progress = track.samples.indexOf(p) / track.count; car.respawn(track);
      const nearest = track.nearest(60, -53, car.progress);
      expect(nearest.y).toBeCloseTo(p.y, 0);
      return car;
    });
    const positions = cars.map(c => [c.x, c.z]); collideCars(cars);
    expect(cars.map(c => [c.x, c.z])).toEqual(positions);
  });

  it('right steering turns clockwise from above, and reverses when backing up', () => {
    const track = new Track(TRACKS[0]), car = new Car(VEHICLES[0], 0, true);
    car.reset(track); car.heading = 0; car.vx = 0; car.vz = 20;
    stepCar(car, { ...NO_INPUT, steer: 1 }, track, 1 / 60, 0);
    expect(car.heading).toBeLessThan(0);
    car.heading = 0; car.vx = 0; car.vz = -10;
    stepCar(car, { ...NO_INPUT, steer: 1 }, track, 1 / 60, 0);
    expect(car.heading).toBeGreaterThan(0);
  });

  it('falls off the upper Moosejaw bridge, lands on the lower road and cannot snap back up from underneath', () => {
    const track=new Track(TRACKS[0]);
    const upper=track.samples.find(p=>p.y>25 && Math.hypot(p.x-60,p.z+53)<1.5)!;
    const car=new Car(VEHICLES[0],0);
    car.progress=car.lastProgress=track.samples.indexOf(upper)/track.count;
    car.respawn(track);
    car.x=upper.x-upper.tz*13; car.z=upper.z+upper.tx*13;
    const lower=track.supportHeight(car.x,car.z,upper.y);
    expect(lower).toBeLessThan(4);
    stepCar(car,NO_INPUT,track,1/60,0);
    expect(car.roadHeight).toBeLessThan(upper.y);
    expect(car.roadHeight).toBeGreaterThan(lower+20);
    for(let tick=1;tick<90;tick++) stepCar(car,NO_INPUT,track,1/60,tick/60);
    expect(car.roadHeight).toBeCloseTo(lower,2);
    car.x=upper.x; car.z=upper.z;
    stepCar(car,NO_INPUT,track,1/60,1.5);
    expect(car.roadHeight).toBeLessThan(4);
    expect(car.lapTimes).toHaveLength(0);
  });

  it.each(TRACKS)('keeps every alternate road in $name on the lap counter through its exit', def => {
    const track = new Track(def);
    for (const branch of track.branches) {
      let progress = branch.start;
      for (const p of branch.samples) {
        const next = track.nearest(p.x, p.z, progress);
        expect(next.onRoad).toBe(true);
        expect(Math.abs(next.progress - progress)).toBeLessThan(0.01);
        progress = next.progress;
      }
      expect(progress).toBeCloseTo(branch.end, 2);
    }
  });

  it('stops a car at the Moosejaw railway only while the train occupies the crossing', () => {
    const track = new Track(TRACKS[0]), p = track.crossing;
    const car = new Car(VEHICLES[0], 0); car.reset(track);
    car.x = p.x; car.z = p.z; car.progress = car.lastProgress = track.nearest(p.x,p.z).progress;
    car.roadHeight = p.y; car.heading = Math.atan2(p.tx,p.tz);
    const input = { ...NO_INPUT, throttle: 1 };
    const occupied = CROSSINGS.falls.period * 0.39;
    stepCar(car,input,track,1/60,occupied);
    expect(car.speed).toBe(0); expect(car.impactUntil).toBeGreaterThan(occupied);
    stepCar(car,input,track,1/60,occupied+3);
    expect(car.speed).toBeGreaterThan(0);
  });

  it.each(TRACKS)('AI can complete all three laps of $name with vehicle collisions', definition => {
    const track = new Track(definition), cars = createGrid(track, VEHICLES[0], VEHICLES[1]);
    let time = 0;
    for (let tick = 0; tick < 60 * 300 && !cars.every(car => car.finished); tick++) {
      time += 1 / 60;
      cars.forEach(car => stepCar(car, aiInput(car, track), track, 1 / 60, time));
      collideCars(cars);
    }
    for (const car of cars) {
      expect(car.finished, `${car.vehicle.name}: lap ${car.lap}, checkpoint ${car.checkpoint}, progress ${car.totalProgress.toFixed(2)}`).toBe(true);
      expect(car.lapTimes).toHaveLength(3);
      expect(Number.isFinite(car.x) && Number.isFinite(car.z)).toBe(true);
    }
  });
});
