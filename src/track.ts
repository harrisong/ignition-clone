import { CatmullRomCurve3, Vector3 } from 'three';
import { CROSSINGS, JUNCTIONS, ROAD_WIDTH, type TrackDefinition } from './config';
import { makeTerrain } from './landscape';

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
  readonly terrain: ReturnType<typeof makeTerrain>;
  private deckCells = new Map<number, [Vector3,Vector3,Vector3][]>();
  private columns: number;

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
    this.terrain=makeTerrain(this);
    this.columns=Math.ceil(this.extentX*2/ROAD_WIDTH)+2;
    this.indexDeck(this.samples,ROAD_WIDTH,0,true);
    for (const branch of this.branches) this.indexDeck(branch.samples,branch.width,0.08,false);
  }

  private indexDeck(samples: TrackPoint[], width: number, offset: number, closed: boolean) {
    const edges=samples.map(p=>[-width/2,width/2].map(d=>new Vector3(p.x-p.tz*d,p.y+offset,p.z+p.tx*d)));
    const count=closed ? samples.length : samples.length-1;
    for(let i=0;i<count;i++) {
      const [a,b]=edges[i], [c,d]=edges[(i+1)%edges.length];
      for(const triangle of [[a,c,b],[b,c,d]] as [Vector3,Vector3,Vector3][]) {
        const xs=triangle.map(p=>Math.floor((p.x+this.extentX)/ROAD_WIDTH));
        const zs=triangle.map(p=>Math.floor((p.z+this.extentZ)/ROAD_WIDTH));
        for(let z=Math.min(...zs);z<=Math.max(...zs);z++) for(let x=Math.min(...xs);x<=Math.max(...xs);x++) {
          const key=z*this.columns+x;
          if(!this.deckCells.has(key)) this.deckCells.set(key,[]);
          this.deckCells.get(key)!.push(triangle);
        }
      }
    }
  }

  // The road used to rank a car can be overhead. Only triangles physically
  // under its footprint and reachable from its current height can support it.
  supportHeight(x: number,z: number,ceiling: number) {
    let floor=this.terrain.heightAt(x,z)-0.26;
    const col=Math.floor((x+this.extentX)/ROAD_WIDTH), row=Math.floor((z+this.extentZ)/ROAD_WIDTH);
    for(const [a,b,c] of this.deckCells.get(row*this.columns+col) ?? []) {
      const bx=b.x-a.x,bz=b.z-a.z,cx=c.x-a.x,cz=c.z-a.z;
      const area=bx*cz-bz*cx;
      if(Math.abs(area)<1e-8) continue;
      const u=((x-a.x)*cz-(z-a.z)*cx)/area, v=(bx*(z-a.z)-bz*(x-a.x))/area;
      if(u < -1e-6 || v < -1e-6 || u+v > 1.000001) continue;
      const y=a.y+u*(b.y-a.y)+v*(c.y-a.y);
      if(y<=ceiling && y>floor) floor=y;
    }
    return floor;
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
