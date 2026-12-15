import { describe, expect, it } from 'vitest';
import { OnlineRace } from './online-race';
import type { HostMessage } from './protocol';

describe('browser-hosted race authority', () => {
  it('expires stale controls, validates inputs, and only respawns the requesting driver', () => {
    let state: Extract<HostMessage, { type: 'state' }>;
    const race = new OnlineRace('ABC234', 'canyon', 'buggy', message => { if (message.type === 'state') state = message; });
    race.addGuest('police');
    let now = 0;
    const advance = (seconds: number) => { for (let tick = 0; tick < seconds * 60; tick++) { now += 1000 / 60; race.advance(1 / 60, now); } };
    advance(3.5);
    race.handle(1, { type: 'input', input: { throttle: 9999, steer: NaN, brake: false, boost: true } }, now);
    advance(0.9);
    const accelerating = state!.cars[5].speed;
    expect(accelerating).toBeGreaterThan(5);
    advance(2);
    expect(state!.cars[5].speed).toBeLessThan(accelerating);
    expect(state!.cars.every(car => Number.isFinite(car.x) && Number.isFinite(car.z))).toBe(true);
    const hostBoost = state!.cars[4].boost;
    race.handle(1, { type: 'respawn' }, now); advance(0.1);
    expect(Math.abs(state!.cars[5].speed)).toBeLessThan(1);
    expect(state!.cars[4].boost).toBe(hostBoost);
  });

  it('finishes at the time limit and lets only the host start a clean rematch', () => {
    let state: Extract<HostMessage, { type: 'state' }>;
    const race = new OnlineRace('ABC234', 'alpine', 'buggy', message => { if (message.type === 'state') state = message; });
    race.addGuest('bus');
    for (let tick = 0; tick < 60 * 305; tick++) race.advance(1 / 60, tick * 1000 / 60);
    expect(state!.phase).toBe('finished');
    expect(state!.cars.slice(0, 4).every(car => car.finished)).toBe(true);
    race.handle(1, { type: 'start' }, 305000);
    expect(race.room.phase).toBe('finished');
    race.handle(0, { type: 'start' }, 305000);
    race.advance(1 / 60, 305017);
    expect(state!).toMatchObject({ race: 2, time: 0, phase: 'countdown' });
    expect(state!.cars.every(car => car.lap === 1 && car.lapTimes.length === 0 && car.speed === 0)).toBe(true);
  });
});
