import { CatmullRomCurve3, Vector3 } from 'three';
import { ROAD_WIDTH, type TrackDefinition } from './config';

export interface TrackPoint { x: number; z: number; tx: number; tz: number; }

export class Track {
  readonly curve: CatmullRomCurve3;
  readonly samples: TrackPoint[];
  readonly length: number;
  readonly count = 720;

  constructor(public definition: TrackDefinition) {
    this.curve = new CatmullRomCurve3(definition.points.map(([x, z]) => new Vector3(x, 0, z)), true, 'centripetal');
    this.curve.arcLengthDivisions = 2400;
    this.length = this.curve.getLength();
    this.samples = Array.from({ length: this.count }, (_, i) => this.at(i / this.count));
  }

  at(progress: number): TrackPoint {
    const t = ((progress % 1) + 1) % 1;
    const p = this.curve.getPointAt(t);
    const tangent = this.curve.getTangentAt(t);
    return { x: p.x, z: p.z, tx: tangent.x, tz: tangent.z };
  }

  nearest(x: number, z: number) {
    let distanceSq = Infinity;
    let index = 0;
    for (let i = 0; i < this.count; i++) {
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
