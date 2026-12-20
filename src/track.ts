import { CatmullRomCurve3, Vector3 } from 'three';
import { CROSSINGS, JUNCTIONS, ROAD_WIDTH, type TrackDefinition } from './config';

export interface TrackPoint { x: number; z: number; y: number; tx: number; tz: number; slope: number; }
export interface Branch { start: number; end: number; width: number; samples: TrackPoint[]; }

function sample(curve: CatmullRomCurve3, t: number): TrackPoint {
  const p = curve.getPointAt(t), tangent = curve.getTangentAt(t);
  const horizontal = Math.hypot(tangent.x, tangent.z);
  return { x: p.x, z: p.z, y: Math.max(0, p.y), tx: tangent.x / horizontal, tz: tangent.z / horizontal, slope: p.y<0?0:tangent.y/horizontal };
}

export class Track {
  readonly curve: CatmullRomCurve3;
  readonly samples: TrackPoint[];
  readonly branches: Branch[];
  readonly crossing: TrackPoint;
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
    const lengths = this.curve.getLengths();
    const fraction = (node: number) => lengths[Math.round(node / definition.points.length * this.curve.arcLengthDivisions)] / this.length;
    this.crossing = this.at(fraction(CROSSINGS[definition.id].node));
    this.branches = JUNCTIONS[definition.id].map(({ from, to, via, width }) => {
      const points = [definition.points[from], ...via, definition.points[to]];
      const curve = new CatmullRomCurve3(points.map(([x,z,y = 0]) => new Vector3(x,y,z)));
      const count = Math.ceil(curve.getLength());
      return { start: fraction(from), end: fraction(to), width, samples: Array.from({length: count + 1}, (_, i) => sample(curve, i / count)) };
    });
    const roads = this.samples.concat(...this.branches.map(b => b.samples));
    this.extentX = Math.max(...roads.map(p => Math.abs(p.x))) + ROAD_WIDTH;
    this.extentZ = Math.max(...roads.map(p => Math.abs(p.z))) + ROAD_WIDTH;
  }

  crossingOffset(time: number) {
    return ((time / CROSSINGS[this.definition.id].period + 0.11) % 1 - 0.5) * 144;
  }

  at(progress: number, branch?: Branch): TrackPoint {
    const t = ((progress % 1) + 1) % 1;
    if (branch && t >= branch.start && t <= branch.end) return branch.samples[Math.round((t - branch.start) / (branch.end - branch.start) * (branch.samples.length - 1))];
    return sample(this.curve, t);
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
    let p = this.samples[index], t = index / this.count, width = ROAD_WIDTH, branch: Branch | undefined;
    for (const b of this.branches) {
      const span = b.end - b.start, last = b.samples.length - 1, window = 32 / this.count;
      if (progress !== undefined && (progress < b.start - window || progress > b.end + window)) continue;
      const low = progress === undefined ? 0 : Math.max(0, Math.floor((progress - window - b.start) / span * last));
      const high = progress === undefined ? last : Math.min(last, Math.ceil((progress + window - b.start) / span * last));
      for (let j = low; j <= high; j++) {
        const q = b.samples[j], d = (x - q.x) ** 2 + (z - q.z) ** 2;
        if (d < distanceSq) { distanceSq = d; p = q; t = b.start + span * j / last; width = b.width; branch = b; }
      }
    }
    const along=(x-p.x)*p.tx+(z-p.z)*p.tz;
    const y=Math.max(0,p.y+p.slope*Math.max(-0.6,Math.min(0.6,along)));
    return { ...p, y, distance: Math.sqrt(distanceSq), progress: t, index: Math.round(t * this.count) % this.count, width, branch,
      lateral: (x - p.x) * -p.tz + (z - p.z) * p.tx,
      onRoad: distanceSq < (width / 2) ** 2 };
  }
}
