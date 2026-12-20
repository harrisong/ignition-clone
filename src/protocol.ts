import type { TrackId, VehicleId } from './config';
import type { Input } from './physics';

export type RacePhase = 'lobby' | 'countdown' | 'racing' | 'finished';
export type ConnectRequest =
  | { type: 'create'; track: TrackId; vehicle: VehicleId }
  | { type: 'join'; code: string; vehicle: VehicleId };

export type ClientMessage =
  | { type: 'configure'; track?: TrackId; vehicle?: VehicleId }
  | { type: 'start' }
  | { type: 'input'; input: Input }
  | { type: 'respawn' }
  | { type: 'leave' };

export interface RoomInfo {
  code: string;
  track: TrackId;
  host: number;
  players: { slot: number; vehicle: VehicleId }[];
  phase: RacePhase;
  race: number;
}

export interface CarState {
  roadHeight: number;
  x: number; z: number; heading: number; vx: number; vz: number; speed: number;
  boost: number; boosting: boolean; drifting: boolean; offRoad: boolean;
  progress: number; totalProgress: number; lap: number; finished: boolean;
  finishTime: number; bestLap: number | null; lapTimes: number[];
}

export type HostMessage =
  | { type: 'joined'; slot: number; room: RoomInfo }
  | { type: 'room'; room: RoomInfo; notice?: string }
  | { type: 'state'; race: number; phase: RacePhase; time: number; countdown: number; cars: CarState[] }
  | { type: 'error'; message: string };
