import { CatmullRomCurve3, Vector3 } from 'three';
import { ROAD_WIDTH, type TrackDefinition } from './config';

export interface TrackPoint { x: number; z: number; y: number; tx: number; tz: number; }

export class Track {
  readonly curve: CatmullRomCurve3;
  readonly samples: TrackPoint[];
  readonly length: number;
  readonly count: number;
  readonly extentX: number;
  readonly extentZ: number;

  constructor(public definition: TrackDefinition) {
    this.curve = new CatmullRomCurve3(definition.points.map(([x, z, y = 0]) => new Vector3(x, y, z)), true, 'centripetal');
    this.curve.arcLengthDivisions = 2400;
    this.length = this.curve.getLength();
    this.count = Math.ceil(this.length);
    this.samples = Array.from({ length: this.count }, (_, i) => this.at(i / this.count));
    this.extentX = Math.max(...this.samples.map(p => Math.abs(p.x))) + ROAD_WIDTH;
    this.extentZ = Math.max(...this.samples.map(p => Math.abs(p.z))) + ROAD_WIDTH;
  }

  at(progress: number): TrackPoint {
    const t = ((progress % 1) + 1) % 1;
    const p = this.curve.getPointAt(t);
    const tangent = this.curve.getTangentAt(t);
    const horizontal = Math.hypot(tangent.x, tangent.z);
    return { x: p.x, z: p.z, y: Math.max(0, p.y), tx: tangent.x / horizontal, tz: tangent.z / horizontal };
  }

  nearest(x: number, z: number, progress?: number) {
    let distanceSq = Infinity;
    let index = 0;
    // Follow the current deck through crossings. Each physics tick moves only a few metres.
    const first = progress === undefined ? 0 : Math.round(progress * this.count) - 32;
    const size = progress === undefined ? this.count : 65;
    for (let j = 0; j < size; j++) {
      const i = (first + j + this.count) % this.count;
      const p = this.samples[i];
      const d = (x - p.x) ** 2 + (z - p.z) ** 2;
      if (d < distanceSq) { distanceSq = d; index = i; }
    }
    const p = this.samples[index];
    return { ...p, distance: Math.sqrt(distanceSq), progress: index / this.count, index,
      lateral: (x - p.x) * -p.tz + (z - p.z) * p.tx,
      onRoad: distanceSq < (ROAD_WIDTH / 2) ** 2 };
  }
}
