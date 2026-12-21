import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CROSSINGS, ROAD_WIDTH, surfaceAt, type Surface, type Vehicle, type VehicleId } from './config';
import { makeLandscape } from './landscape';
import { outcrop, palmCrown, pineBoughs } from './scenery-geometry';
import { photoTexture, surfaceTexture } from './surface-texture';
import { Car } from './physics';
import { Track, type TrackPoint } from './track';

const materials = new Map<string, THREE.MeshStandardMaterial>();
function material(color: number, roughness = 0.85) {
  const key = `${color}:${roughness}`;
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness }));
  return materials.get(key)!;
}

function box(parent: THREE.Group, w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material(color));
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
  parent.add(mesh); return mesh;
}

function cylinder(parent: THREE.Group, top: number, bottom: number, height: number, color: number, x: number, y: number, z: number, segments = 7) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, segments), material(color));
  mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
  parent.add(mesh); return mesh;
}

function detailedProp(parent: THREE.Group, geometry: THREE.BufferGeometry, color: number, tile: Parameters<typeof photoTexture>[0]) {
  const key=`${tile}:${color}`;
  if (!materials.has(key)) materials.set(key,new THREE.MeshStandardMaterial({color,map:photoTexture(tile),roughness:0.92,side:THREE.DoubleSide}));
  const mesh=new THREE.Mesh(geometry,materials.get(key)!);mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);return mesh;
}

function beam(parent:THREE.Group, a: THREE.Vector3, b: THREE.Vector3, width:number, depth:number, color:number) {
  const line=b.clone().sub(a);
  const piece=box(parent,width,line.length(),depth,color);
  piece.position.copy(a).lerp(b,0.5); piece.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),line.normalize());
}

function panel(parent: THREE.Group, w: number, h: number, d: number, color: number, y: number, z: number, radius: number) {
  const mesh = new THREE.Mesh(new RoundedBoxGeometry(w,h,d,2,radius),material(color,0.42));
  mesh.position.set(0,y,z); parent.add(mesh); return mesh;
}

// Loft rounded cross-sections down the length of the car. The exponent controls
// the difference between a Beetle's domed back and the shoulder of a police sedan.
function shell(parent: THREE.Group, color: number, floor: number, sections: [number, number, number][], exponent = 0.36) {
  const vertices: number[] = [], indices: number[] = [];
  const profile = new THREE.CatmullRomCurve3(sections.map(([z,w,h])=>new THREE.Vector3(w,h,z)));
  const rings = profile.getPoints((sections.length-1)*5), sides=24;
  for (const [i,section] of rings.entries()) {
    for (let j=0;j<sides;j++) {
      const angle=j*Math.PI*2/sides, cosine=Math.cos(angle), sine=Math.sin(angle);
      const height=(1+Math.sign(sine)*Math.abs(sine)**exponent)/2;
      const inset=1-0.10*height**3;
      vertices.push(-section.x/2*Math.sign(cosine)*Math.abs(cosine)**exponent*inset,floor+(section.y-floor)*height,section.z);
      if (i===0) continue;
      const a=(i-1)*sides+j, b=(i-1)*sides+(j+1)%sides;
      indices.push(a,a+sides,b,b,a+sides,b+sides);
    }
  }
  const n=(rings.length-1)*sides;
  for(let j=1;j<sides-1;j++) indices.push(0,j,j+1,n,n+j+1,n+j);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material(color,0.36)); mesh.castShadow = true; parent.add(mesh);
}

function roadWheel(parent: THREE.Group, radius: number, tread: number, x: number, z: number, alloy: number) {
  const part=new THREE.Group(); part.rotation.z=-Math.sign(x)*Math.PI/2;
  const profile=[[0.45,-0.49],[0.78,-0.5],[0.93,-0.43],[0.99,-0.26],[1,-0.05],[0.985,0],[1,0.05],[0.99,0.26],[0.93,0.43],[0.78,0.5],[0.45,0.49]];
  const tyre=new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r*radius,y*tread)),24),material(0x242422)); part.add(tyre);
  cylinder(part,radius*0.58,radius*0.56,tread*1.02,alloy,0,0,0,20);
  cylinder(part,radius*0.46,radius*0.46,0.025,0x363c3c,0,tread*0.52,0,20);
  for(let spoke=0;spoke<5;spoke++) {
    const a=spoke*Math.PI*2/5;
    box(part,radius*0.15,0.05,radius*0.38,alloy,Math.sin(a)*radius*0.29,tread*0.55,Math.cos(a)*radius*0.29).rotation.y=a;
  }
  cylinder(part,radius*0.16,radius*0.19,0.09,alloy,0,tread*0.56,0,14);
  for(let lug=0;lug<14;lug++) {
    const angle=lug*Math.PI/7;
    box(part,0.07,tread*0.78,0.04,0x343636,Math.sin(angle)*radius,0,Math.cos(angle)*radius).rotation.y=angle;
  }
  const axle=new THREE.Group(); axle.add(part); bakeBody(axle);
  axle.name='axle'; axle.position.set(x,radius,z); parent.add(axle);
}

// Paint, rubber and glass retain their own finish. Bake the fixed parts so the
// extra geometry doesn't add a draw call per spoke or mirror in split-screen.
function bakeBody(group: THREE.Group) {
  group.updateMatrixWorld(true);
  const batches=new Map<THREE.Material,THREE.BufferGeometry[]>();
  group.traverse(o=>{
    if (!(o instanceof THREE.Mesh)) return;
    const part=o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    part.deleteAttribute('uv'); part.applyMatrix4(o.matrixWorld);
    if (!batches.has(o.material)) batches.set(o.material,[]);
    batches.get(o.material)!.push(part); o.geometry.dispose();
  });
  group.clear();
  for(const [finish,parts] of batches) {
    const geometry=mergeGeometries(parts)!; parts.forEach(p=>p.dispose());
    const mesh=new THREE.Mesh(geometry,finish); mesh.castShadow=true; group.add(mesh);
  }
}

export function buildCar(id: VehicleId, color: number): THREE.Group {
  const group = new THREE.Group();
  const lengths: Record<VehicleId, number> = { buggy: 4.7, evac: 5, police: 6.6, redneck: 6.2, bus: 8.8, bug: 5.1, smoke: 7.5, banana: 5.6, monster: 6.1, vegas: 6.5, ignition: 6.8 };
  const length = lengths[id], half = length / 2, width = id === 'bus' || id === 'monster' ? 3.6 : 3.1;
  const lifted = id === 'monster' || id === 'evac';
  const wheelSize = id === 'monster' ? 1.32 : lifted || id === 'smoke' ? 0.96 : 0.72;
  const body = new THREE.Group(); group.add(body); body.position.y = lifted ? wheelSize - 0.55 : 0;
  const glass = 0x263840, chrome = 0xb6bab2;
  const curved = id === 'bug' || id === 'banana';
  const hood = id === 'police' ? 0x1e2225 : color;
  shell(body, id === 'smoke' ? 0x323232 : hood, 0.78, [[-half, width * (curved ? 0.7 : 0.91), curved ? 1.31 : 1.64], [-half * 0.64, width, 1.83], [0,width*0.96,1.82], [half * 0.52, width, 1.83], [half, width * (curved ? 0.68 : 0.93), curved ? 1.27 : 1.67]],curved?0.67:0.32);
  for (const end of [-1, 1]) box(body, width * 0.95, 0.23, 0.2, chrome, 0, 1.0, end * half);
  if (id === 'bus') {
    panel(group,3.35,2.25,6.6,color,2.75,-0.65,0.23);
    box(group,2.95,1.12,0.1,0x324e58,0,2.94,2.68);
    box(group,2.8,0.82,0.1,glass,0,3.05,-3.98);
    box(group,0.14,0.86,0.13,color,0,3.05,-3.99);
    panel(group,2.38,0.8,1.8,color,1.91,3.49,0.24);
    for (const x of [-1.7, 1.7]) {
      box(group,0.06,0.22,6.3,0x313b36,x,1.95,-0.65);
      for(let i=0;i<6;i++) box(group,0.08,1.0,0.84,0x334f59,x,3.03,-3.24+i*1.03);
    }
    panel(group,3.5,0.32,6.85,0xffbd38,3.9,-0.65,0.15);
    for(let z=-3.35;z<2.6;z+=0.92) box(group,3.24,0.055,0.08,0xe49624,0,4.08,z);
    for(const side of [-1,1]) box(group,0.46,0.23,0.09,0xc74225,side*1.14,3.63,2.68);
  } else if (id === 'smoke') {
    panel(body,2.3,1.12,2.3,color,2.0,2.15,0.16);
    panel(body,3.0,1.6,2.15,color,2.45,-0.05,0.13);
    box(body, 2.65, 0.84, 0.12, glass, 0, 2.93, 1.07);
    box(body, 3.15, 0.25, 2.35, 0xf0ae24, 0, 3.37, -0.05);
    for (const side of [-1, 1]) cylinder(body, 0.18, 0.18, 2.65, chrome, side * 1.37, 2.88, -1.35);
    cylinder(body, 0.82, 0.82, 0.16, 0x202626, 0, 1.91, -2.5);
  } else if (lifted) {
    panel(body,width*0.91,1.15,2.95,glass,2.28,-0.62,0.12);
    panel(body,width*0.97,0.28,3.08,id==='evac'?0xdcc9a0:color,2.97,-0.62,0.13);
    for (const side of [-1, 1]) box(body, 0.18, 1.12, 1.24, color, side * width * 0.44, 2.26, -1.45);
    if (id === 'evac') {
      box(body, 1.65, 0.04, 0.53, 0xa82c24, 0, 3.13, -0.62);
      box(body, 0.54, 0.05, 1.66, 0xa82c24, 0, 3.14, -0.62);
    } else box(body, 2.84, 0.45, 1.2, 0x202327, 0, 2.0, -2.32);
  } else {
    const compact = id === 'buggy', top = compact || id === 'bug' ? 2.95 : 2.68;
    const roofLength = compact ? 2.1 : curved ? 1.35 : 1.85;
    const roofColor = compact ? 0xf5eedb : id === 'redneck' ? 0x231d1a : color;
    shell(body, glass, 1.7, [[-half * 0.85, 2.52, 1.78], [-0.38 - roofLength / 2, 2.65, top-0.1], [-0.38,2.64,top], [-0.38 + roofLength / 2, 2.63, top-0.1], [half * 0.48, 2.72, 1.8]],curved?0.8:0.44);
    if (curved) {
      shell(body, color, top - 0.08, [[-1.18, 1.72, top], [-0.75, 2.3, top + 0.23], [-0.08, 2.35, top + 0.27], [0.42, 1.96, top]]);
    } else panel(body,2.36,0.22,roofLength,roofColor,top,-0.38,0.1);
    for (const side of [-1, 1]) {
      const pillar = box(body, 0.12, top - 1.65, 0.14, roofColor, side * 1.25, (top + 1.7) / 2, -0.46);
      pillar.rotation.z = side * 0.14;
    }
    if (curved) {
      for (const side of [-1, 1]) for (const end of [-1, 1]) {
        const fender = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), material(color,0.38));
        fender.scale.set(0.58, 0.64, 1.02); fender.position.set(side * 1.27, 1.43, end * half * 0.64); body.add(fender);
      }
      if (id === 'banana') box(body, 2.67, 0.2, 0.63, color, 0, 1.99, -half * 0.8);
    } else if (id === 'police') {
      for (const side of [-1, 1]) {
        box(body, 0.16, 0.88, 2.65, color, side * 1.46, 1.34, -0.2);
        box(body, 0.95, 0.32, 0.57, side < 0 ? 0xf34431 : 0x389eff, side * 0.54, top + 0.24, -0.35);
      }
    } else {
      const stripe = compact ? 0xf4ede1 : id === 'vegas' || id === 'redneck' ? 0xffca20 : 0xc9392a;
      for (const side of [-1, 1]) {
        const band = box(body, id === 'redneck' ? 0.55 : 0.28, 0.045, half * 0.48, stripe, side * 0.58, 1.77, half * 0.76); band.rotation.x = 0.1;
      }
      if (id === 'redneck') {
        for (const side of [-1, 0, 1]) {
          const lick = new THREE.Mesh(new THREE.ConeGeometry(0.39, 1.5, 4), material(0xef9b13));
          lick.position.set(side * 0.71, 1.84, half * 0.68); lick.rotation.x = -Math.PI / 2; lick.scale.z = 0.1; body.add(lick);
        }
      }
      if (id === 'ignition') {
        box(body, 3.18, 0.22, 0.6, 0xb62c29, 0, 1.99, -half * 0.93);
        for (const side of [-1, 1]) box(body, 0.16, 0.55, 3.95, 0xb82c21, side * 1.46, 1.24, -0.2);
        const number = box(body, 0.32, 0.05, 1.2, 0x205c96, 0, top + 0.11, -0.38); number.rotation.y = -0.24;
      }
    }
  }
  for (const x of [-width * 0.32, width * 0.32]) {
    if (curved || id==='buggy' || id==='evac') {
      cylinder(body,0.27,0.3,0.16,chrome,x,1.43,half,18).rotation.x=Math.PI/2;
      cylinder(body,0.21,0.24,0.06,0xffefbc,x,1.43,half+0.1,18).rotation.x=Math.PI/2;
    } else box(body, 0.56, 0.3, 0.12, 0xfff4c0, x, 1.5, half);
    box(body, 0.48, 0.25, 0.12, 0xce4335, x, 1.29, -half);
  }
  if (!curved) {
    box(body, width * 0.45, 0.4, 0.1, 0x252a2b, 0, 1.42, half + 0.03);
    for (let i = -2; i <= 2; i++) box(body, 0.085, 0.34, 0.035, chrome, i * 0.22, 1.42, half + 0.09);
  }
  for(const side of [-1,1]) {
    const mirror=panel(body,0.4,0.27,0.42,hood,id==='bus'?2.85:2.05,half*0.39,0.1); mirror.position.x=side*(width/2+0.08);
    if (id!=='bus' && id!=='smoke') box(body,0.085,0.1,0.42,chrome,side*width*0.48,1.59,-0.37);
  }
  bakeBody(group);
  for (const x of [-width / 2, width / 2]) for (const z of id === 'smoke' ? [-2.83, -1.34, 2.45] : [-length * 0.31, length * 0.31]) {
    roadWheel(group,wheelSize,id==='monster'?1.0:0.61,x,z,chrome);
  }
  const flame = new THREE.Group(); flame.name = 'flame';
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.4, 5), new THREE.MeshBasicMaterial({ color: 0x83f3ee }));
  cone.rotation.x = -Math.PI / 2; cone.position.set(0, 1.1, -length / 2 - 1.5); flame.add(cone);
  flame.visible = false; group.add(flame);
  return group;
}

function randomGenerator(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

function ribbon(path: TrackPoint[], width: number, y: number, color: number, closed = true, surface?: Surface) {
  const vertices: number[] = [], indices: number[] = [], uv: number[] = [];
  const segments = path.length - (closed ? 0 : 1);
  for (let i = 0; i <= segments; i++) {
    const p = path[i % path.length];
    for (const edge of [-1, 1]) {
      const d = edge * width / 2;
      vertices.push(p.x - p.tz * d, p.y + y, p.z + p.tx * d);
      uv.push((edge+1)/2,i/12);
    }
    if (i < segments) {
      const n = i * 2;
      indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const roadMaterial = surface ? new THREE.MeshStandardMaterial({color,map:surfaceTexture(surface)}) : material(color);
  if (surface==='tarmac' || surface==='snow' || surface==='dirt') {
    // Broad worn wheel paths and irregular margins read at race-camera distance.
    roadMaterial.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
        float s=vMapUv.x+0.006*sin(vMapUv.y*4.0);
        float ruts=exp(-85.0*(s-0.28)*(s-0.28))+exp(-85.0*(s-0.72)*(s-0.72));
        diffuseColor.rgb *= 1.0-0.26*ruts;
        float edge=1.0-smoothstep(0.01,0.11,min(s,1.0-s));
        diffuseColor.rgb *= 1.0+edge*0.26;`);
    };
  }
  const mesh = new THREE.Mesh(geometry, roadMaterial); mesh.receiveShadow = true;
  // The route winds clockwise; render both faces to support every custom route.
  mesh.material.side = THREE.DoubleSide;
  return mesh;
}

// Scenery is static. Submit a batch per material per district instead of a draw
// call for every sleeper, tree branch and window in each camera view.
function batchScenery(group: THREE.Group) {
  group.updateMatrixWorld(true);
  const batches = new Map<string, { meshes: THREE.Mesh[]; material: THREE.Material }>();
  group.traverse(o => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || !(o.material instanceof THREE.MeshStandardMaterial) || !o.geometry.attributes.uv) return;
    const pos = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    const key = `${o.material.uuid}:${Math.floor(pos.x/90)}:${Math.floor(pos.z/90)}`;
    if (!batches.has(key)) batches.set(key,{meshes:[], material:o.material});
    batches.get(key)!.meshes.push(o);
  });
  for (const { meshes, material } of batches.values()) {
    if (meshes.length < 2) continue;
    const parts = meshes.map(m => m.geometry.clone().applyMatrix4(m.matrixWorld));
    const merged = mergeGeometries(parts); parts.forEach(p=>p.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged,material); mesh.castShadow=mesh.receiveShadow=true; group.add(mesh);
    meshes.forEach(m=>{m.removeFromParent(); m.geometry.dispose();});
  }
}

function textSign(text: string, background: string, foreground: string, width = 24, height = 5) {
  const canvas = document.createElement('canvas'); canvas.width = 768; canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = background; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = 'italic 900 88px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = foreground; ctx.fillText(text, 384, 86);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }));
}

function disposeGroup(group: THREE.Group) {
  group.traverse(object => {
    if (object instanceof THREE.Mesh) {
      if (object instanceof THREE.InstancedMesh) object.dispose();
      object.geometry.dispose();
      const mats = Array.isArray(object.material) ? object.material : [object.material];
      mats.forEach(mat => {
        if (mat instanceof THREE.MeshBasicMaterial || mat.vertexColors || mat.map) {
          if (mat.map?.wrapS !== THREE.RepeatWrapping) mat.map?.dispose();
          mat.dispose();
        }
      });
    }
  });
  group.clear();
}

interface Particle { mesh: THREE.Mesh; life: number; maxLife: number; vx: number; vz: number; }

export class GameScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(39, 1, 0.5, 1800);
  private world = new THREE.Group();
  private carGroup = new THREE.Group();
  private carMeshes: THREE.Group[] = [];
  private particles: Particle[] = [];
  private particleCursor = 0;
  private lastParticle: number[] = [];
  private movingObstacle = new THREE.Group();
  private target = new THREE.Vector3();
  private cameraPosition = new THREE.Vector3();
  private light: THREE.DirectionalLight;
  private skyLight = new THREE.HemisphereLight(0xe5f0e9,0x61564b,2.1);
  private track!: Track;
  private worldScale = 1;
  private previewCar!: THREE.Group;
  private overview = false;
  private secondCamera = new THREE.PerspectiveCamera(39, 1, 0.5, 1800);
  private secondTarget = new THREE.Vector3();
  private chaseAngles = [0,0];
  private resizeObserver: ResizeObserver;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setClearColor(0x171d1e, 0);
    container.appendChild(this.renderer.domElement);
    this.scene.add(this.skyLight);
    this.light = new THREE.DirectionalLight(0xffe1ac, 3.7);
    this.light.position.set(-110, 210, 80);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 2048);
    Object.assign(this.light.shadow.camera, { left: -220, right: 220, top: 180, bottom: -180, near: 1, far: 500 });
    this.light.shadow.bias = -0.0005;
    this.light.shadow.normalBias = 0.35;
    this.scene.add(this.light, this.world, this.carGroup);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    for (let i = 0; i < 90; i++) {
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xd9bf8b, transparent: true, opacity: 0, depthWrite: false }));
      mesh.visible = false; this.scene.add(mesh);
      this.particles.push({ mesh, life: 0, maxLife: 1, vx: 0, vz: 0 });
    }
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer.setSize(w, h); this.camera.aspect = w / Math.max(h, 1); this.camera.updateProjectionMatrix();
  }

  garagePortraits(vehicles: Vehicle[]) {
    const showroom = new THREE.Scene();
    showroom.add(new THREE.HemisphereLight(0xfff8e6, 0x8499a0, 2.6));
    const key = new THREE.DirectionalLight(0xffefcd, 3); key.position.set(6, 12, 8); showroom.add(key);
    const camera = new THREE.OrthographicCamera(-5.8, 5.8, 3.25, -3.25, 0.1, 50);
    camera.position.set(11, 8.5, 9); camera.lookAt(0, 1.5, 0);
    this.renderer.setSize(240, 135, false);
    const portraits = vehicles.map(v => {
      const car = buildCar(v.id, v.color); showroom.add(car);
      this.renderer.render(showroom, camera);
      const image = this.renderer.domElement.toDataURL(); showroom.remove(car); disposeGroup(car);
      return image;
    });
    this.resize(); return portraits;
  }

  loadTrack(track: Track, vehicle: Vehicle) {
    this.track = track;
    disposeGroup(this.world); disposeGroup(this.carGroup);
    this.scene.remove(this.movingObstacle); disposeGroup(this.movingObstacle);
    this.scene.background = null;
    this.carMeshes = [];
    this.particles.forEach(p => { p.life = 0; p.mesh.visible = false; });
    const def = track.definition;
    const dusk=def.id==='hongkong';
    this.light.color.set(def.id === 'harbor' ? 0xc5e6ff : dusk ? 0xffc89c : 0xffe1ac);
    this.light.intensity=def.id==='harbor'?1.35:dusk?2.3:3.0;
    this.skyLight.intensity=def.id==='harbor'?1.3:2.1;
    const rand = randomGenerator(138 + def.id.length);
    const radiusX = track.extentX * 1.42, radiusZ = track.extentZ * 1.42;
    this.worldScale = Math.max(radiusX / 187, radiusZ / 155);
    const shadowSpan = Math.max(radiusX, radiusZ);
    Object.assign(this.light.shadow.camera, { left: -shadowSpan, right: shadowSpan, top: shadowSpan, bottom: -shadowSpan, far: 1000 });
    this.light.position.set(-220, 420, 160); this.light.shadow.camera.updateProjectionMatrix();
    const landscape = makeLandscape(track); this.world.add(landscape.ground, landscape.water);
    const surfaceColors: Record<Surface,number> = {tarmac:def.id==='falls'?0xf1e4cf:0xcacdd0,dirt:def.id==='canyon'?0xe4b58a:0xd6c2a1,wood:0xe1c5a9,snow:0xe6ebf2,cinder:0x8a8580};
    this.world.add(ribbon(track.samples, ROAD_WIDTH + 1.45, 0.12,0xad9b81,true,'dirt'));
    let first = 0;
    for (let i=1;i<=track.count;i++) {
      const surface = surfaceAt(def.id,first/track.count);
      if (i<track.count && surfaceAt(def.id,i/track.count)===surface) continue;
      const section = track.samples.slice(first,i); section.push(track.samples[i%track.count]);
      const deck=def.id==='island' && surface==='wood'?'tarmac':surface;
      this.world.add(ribbon(section,ROAD_WIDTH,0.26,surfaceColors[deck],false,deck)); first=i;
    }
    for (const b of track.branches) {
      const surface = def.id==='ruins'?'wood':def.id==='alpine'?'snow':def.id==='harbor'||dusk?'tarmac':'dirt';
      this.world.add(ribbon(b.samples,b.width,0.34,surfaceColors[surface],false,surface));
    }
    const segments = Math.floor(track.length / 14);
    const dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.03, 4), material(0xcebb7f), segments);
    const marker = new THREE.Object3D();
    let dashCount = 0;
    for (let i = 0; i < segments; i++) {
      const p = track.at(i / segments), ahead = track.at((i + 0.25) / segments);
      marker.position.set(p.x, p.y + 0.31, p.z);
      marker.rotation.set(0, Math.atan2(p.tx, p.tz), 0); marker.rotateX(-Math.atan2(ahead.y - p.y, Math.hypot(ahead.x - p.x, ahead.z - p.z)));
      const surface = surfaceAt(def.id,i/segments);
      if (surface === 'tarmac' || (def.id==='island' && surface==='wood')) { marker.updateMatrix(); dashes.setMatrixAt(dashCount++, marker.matrix); }
      const bed = landscape.heightAt(p.x,p.z);
      if (p.y-bed > 4) {
        for (const side of [-9, 9]) box(this.world, 1.1, p.y-bed+1, 1.1, def.rock, p.x - side * p.tz, (p.y+bed-1)/2, p.z + side * p.tx);
      }
      if (surface==='wood' && def.id!=='island') {
        for (let plank=0; plank<5; plank++) {
          const q=track.at((i+plank/5)/segments);
          const seam=box(this.world,ROAD_WIDTH,0.1,0.18,0x594938,q.x,q.y+0.32,q.z); seam.rotation.y=Math.atan2(q.tx,q.tz);
        }
      }
    }
    dashes.count=dashCount;
    this.world.add(dashes);
    this.addRoadside(track,landscape.heightAt);

    const start = track.at(0);
    const gate = new THREE.Group(); gate.position.set(start.x, start.y + 0.3, start.z); gate.rotation.y = Math.atan2(start.tx, start.tz);
    for (let x = 0; x < 10; x++) for (let z = 0; z < 3; z++) box(gate, ROAD_WIDTH / 10, 0.015, 1.4, (x + z) % 2 ? 0xeff0db : 0x283638, (x - 4.5) * ROAD_WIDTH / 10, 0.03, (z - 1) * 1.4);
    for (const side of [-1, 1]) {
      box(gate, 0.8, 10, 0.8, 0x303c3a, side * 12, 5, 0);
      box(gate, 2, 1, 2, 0xd6c097, side * 12, 0.5, 0);
    }
    // A cloth finish banner dips between its posts, like the one over the island straight.
    const banner=new THREE.PlaneGeometry(24,2.5,16,2), colors:number[]=[];
    const cloth=banner.toNonIndexed(); banner.dispose();
    const vertices=cloth.getAttribute('position');
    for(let i=0;i<vertices.count;i++) {
      const x=vertices.getX(i), y=vertices.getY(i);
      vertices.setXYZ(i,x,y-1.1*(1-(x/12)**2),0.26*Math.sin(x*0.8));
      const square=Math.floor(i/6), value=(square%16+Math.floor(square/16))%2?0.88:0.035;
      colors.push(value,value,value);
    }
    cloth.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));cloth.computeVertexNormals();
    const flag=new THREE.Mesh(cloth,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide}));flag.position.y=9.2;gate.add(flag);
    this.world.add(gate);

    // Hand-built scenery, distributed deterministically clear of the road.
    for (let i = 0; i < 360; i++) {
      const edge = track.at(rand()), setback = (rand() > 0.5 ? 1 : -1) * (22 + rand() * 42);
      const x = edge.x - edge.tz * setback, z = edge.z + edge.tx * setback;
      const scale = 0.65 + rand() * 1.4;
      if ((x / radiusX) ** 2 + (z / radiusZ) ** 2 > 0.94 || track.nearest(x, z).distance < ROAD_WIDTH / 2 + scale * 9) continue;
      const bank = landscape.heightAt(x,z); if (bank < -3.8) continue;
      const prop = new THREE.Group(); prop.position.set(x, bank - 0.3, z); prop.rotation.y = rand() * Math.PI * 2;
      if (def.id === 'canyon') {
        if (rand() > 0.57) {
          cylinder(prop, 0.65, 0.85, 6.5, 0x46694e, 0, 3.25, 0, 6);
          for (const side of [-1, 1]) {
            box(prop, 2.1, 0.9, 0.9, 0x46694e, side * 1.2, 3 + side * 0.5, 0);
            cylinder(prop, 0.45, 0.5, 2.4, 0x46694e, side * 2, 4 + side * 0.5, 0, 6);
          }
        } else {
          const height = 2 + rand() * 8;
          detailedProp(prop,outcrop(4+rand()*3,height,rand()*6),0xddaf88,'sandstone');
        }
      } else if (def.id === 'falls' && x > 128 && rand() > 0.55) {
        detailedProp(prop,new THREE.BoxGeometry(6,4,9),0xc06548,'timber').position.y=2;
        for (const side of [-1, 1]) {
          const roof = box(prop, 3.8, 0.4, 10, 0x514842, side * 1.6, 4.8, 0); roof.rotation.z = -side * 0.48;
        }
        box(prop, 2.4, 3.0, 0.1, 0xe0d8b7, 0, 1.5, 4.52);
        cylinder(prop,1.4,1.5,5.4,0xb7a792,4.6,2.7,-1.4,18);
        cylinder(prop,0.2,1.55,1.4,0x8b918a,4.6,6.1,-1.4,18);
      } else if (def.id === 'alpine' || def.id === 'falls' || (dusk && z>76)) {
        cylinder(prop, 0.6, 0.8, 5, 0x635348, 0, 2.5, 0);
        const seed=rand()*6;
        detailedProp(prop,pineBoughs(4.2,seed),0x739459,'forest');
        if (def.id==='alpine') { const snow=detailedProp(prop,pineBoughs(3.7,seed),0xe3e8e0,'snow'); snow.scale.setScalar(0.72); snow.position.y=3.25; }
      } else if (def.id === 'harbor' || dusk) {
        const height = 5 + rand() * 13;
        detailedProp(prop,new THREE.BoxGeometry(7,height,11),0x88929c,'masonry').position.y=height/2;
        for (let floor=2;floor<height;floor+=2.8) for(const side of [-1,1]) for(let bay=-1;bay<=1;bay++) box(prop,0.12,1.05,1.9,(floor+bay)%3<1?0x403f3b:0xffc464,side*3.53,floor,bay*3.1);
        box(prop,2.4,1.3,2.8,0x666772,1.4,height+0.6,1.1);
      } else if (def.id === 'ruins' && rand()>0.78) {
        for (let tier=0;tier<6;tier++) detailedProp(prop,new THREE.BoxGeometry(11-tier*1.45,1.45,11-tier*1.45),0xbbbc86,'sandstone').position.y=0.72+tier*1.45;
        for(let step=0;step<9;step++) box(prop,2.6,0.6,1.2,0x9c9277,0,0.3+step*0.56,5.9-step*0.51);
      } else if (def.id === 'island' || def.id==='ruins') {
        cylinder(prop,0.38,0.72,9.4,0x856240,0,4.7,0,12);
        detailedProp(prop,palmCrown(rand()*6),0xa2cc67,'forest');
      } else {
        detailedProp(prop,outcrop(5.5,3.8+rand()*3.5,rand()*6),0xc7c1b1,'basalt');
      }
      prop.scale.setScalar(scale); this.world.add(prop);
    }
    this.addLandmarks(track,landscape.heightAt);
    this.buildCrossing(track);
    // Rock outcrops form the circuit's central landmark.
    if (def.id === 'canyon') {
      for (let i = 0; i < 6; i++) {
        const x = -39 + i * 10, z = -4 + Math.sin(i * 2) * 9;
        if (track.nearest(x, z).distance < 23) continue;
        const h = 16 + rand() * 16;
          detailedProp(this.world,outcrop(10,h,i*1.91),0xe8aa77,'sandstone').position.set(x,landscape.heightAt(x,z)-2,z);
      }
    }
    // Direction boards and trackside flags.
    for (const t of [0.12, 0.32, 0.51, 0.69, 0.85]) {
      const p = track.at(t), g = new THREE.Group();
      g.position.set(p.x - p.tz * 15, p.y, p.z + p.tx * 15);
      g.rotation.y = Math.atan2(p.tx, p.tz) - Math.PI / 2;
      box(g, 0.3, 5, 0.3, 0x354443, -3, 2.5, 0); box(g, 0.3, 5, 0.3, 0x354443, 3, 2.5, 0);
      const board = textSign('› › ›', '#263635', '#e4f451', 9, 3.2); board.position.y = 4.7; g.add(board);
      this.world.add(g);
    }
    for (let i = 0; i < 5; i++) {
      const p = track.at(0.04 + i * 0.018);
      const x = p.x + p.tz * 16, z = p.z - p.tx * 16;
      cylinder(this.world, 0.12, 0.12, 12, 0x364541, x, 6, z, 5);
      const flag = box(this.world, 2.4, 7.5, 0.08, i % 2 ? 0xe4f451 : 0xece6cf, x + 1.2, 8, z);
      flag.rotation.y = -0.3;
    }
    batchScenery(this.world); this.renderer.shadowMap.needsUpdate=true;
    this.previewCar = buildCar(vehicle.id, vehicle.color);
    const p = track.at(0.018); this.previewCar.position.set(p.x, p.y + 0.4, p.z); this.previewCar.rotation.y = Math.atan2(p.tx, p.tz);
    this.world.add(this.previewCar);
    this.resetCamera();
  }

  private addRoadside(track: Track, ground:(x:number,z:number)=>number) {
    const id=track.definition.id, segments=Math.ceil(track.length/6);
    const edge=(p:TrackPoint,side:number,d:number,h:number)=>new THREE.Vector3(p.x-p.tz*side*d,p.y+h,p.z+p.tx*side*d);
    for(let i=0;i<segments;i++) {
      const t=i/segments, p=track.at(t), q=track.at((i+1)/segments);
      const bridge=p.y-ground(p.x,p.z)>4.5;
      const farm=id==='falls' && (t>0.85 || (t>0.11 && t<0.22));
      const town=id==='harbor' || (id==='hongkong' && p.z<70) || (id==='canyon' && t>0.90);
      if(!bridge && !farm && !town) continue;
      if(track.branches.some(b=>Math.abs(b.start-t)<0.012 || Math.abs(b.end-t)<0.012)) continue;
      for(const side of [-1,1]) {
        const setback=ROAD_WIDTH/2+(farm?2.1:0.45);
        const a=edge(p,side,setback,0), b=edge(q,side,setback,0);
        if(farm) {a.y=ground(a.x,a.z);b.y=ground(b.x,b.z);}
        if (bridge) {
          const slab=new THREE.BoxGeometry(0.8,1.6,a.distanceTo(b)+0.1);
          const fascia=detailedProp(this.world,slab,0xb7ac92,id==='falls'||id==='ruins'?'timber':'sandstone');
          fascia.position.copy(a).lerp(b,0.5); fascia.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),b.clone().sub(a).normalize());fascia.position.y-=0.46;
        }
        if(farm || bridge) {
          const timber=farm||id==='falls'||id==='ruins', color=timber?0x765938:0x797b79;
          box(this.world,0.38,1.95,0.38,color,a.x,a.y+0.9,a.z);
          for(const lift of [0.72,1.52]) beam(this.world,a.clone().add(new THREE.Vector3(0,lift,0)),b.clone().add(new THREE.Vector3(0,lift,0)),timber?0.23:0.16,0.2,color);
        } else if(town) {
          beam(this.world,a,b,1.65,0.42,0x87837a);
          if(i%5===0) {
            cylinder(this.world,0.13,0.24,6.4,0x514e4a,a.x,a.y+3.2,a.z,10);
            box(this.world,1.6,0.36,0.65,0xffde82,a.x-p.tz*side*0.55,a.y+6.4,a.z+p.tx*side*0.55);
          }
        }
      }
    }
    if(id==='island') {
      // Red steel arches frame the long elevated causeway in the original race view.
      const a=0.155,b=0.235;
      for(const side of [-1,1]) {
        let previous: THREE.Vector3 | undefined;
        for(let n=0;n<=16;n++) {
          const u=n/16,p=track.at(a+(b-a)*u),foot=edge(p,side,11,0.4),arch=foot.clone(); arch.y+=13*Math.sin(Math.PI*u);
          if(previous) beam(this.world,previous,arch,0.95,0.85,0xa43629);
          if(n%2===0 && n>0 && n<16) beam(this.world,foot,arch,0.36,0.36,0x953628);
          previous=arch;
        }
      }
    }
    if(id==='falls') {
      // The opening village street runs alongside the railway before it turns
      // inland. Use the road's grade so the sleepers sit on the embankment.
      for(let i=-6;i<20;i++) {
        const p=track.at(i*2.5/track.length),q=track.at((i+1)*2.5/track.length);
        const a=edge(p,1,17,-0.15),b=edge(q,1,17,-0.15);
        beam(this.world,a,b,5,0.5,0x675f52);
        const sleeper=box(this.world,4.5,0.26,0.65,0x625041,a.x,a.y+0.29,a.z);sleeper.rotation.y=Math.atan2(p.tx,p.tz);
        for(const offset of [-1.35,1.35]) beam(this.world,edge(p,1,17+offset,0.33),edge(q,1,17+offset,0.33),0.17,0.2,0x8d877a);
      }
      for(let i=0;i<46;i++) {
        const p=track.at(0.865+i*0.0026), distance=24+9*(i%3);
        const x=p.x-p.tz*distance,z=p.z+p.tx*distance;
        if(track.nearest(x,z).distance<14 || ground(x,z)<-1) continue;
        const bale=cylinder(this.world,1.45,1.45,2.8,0xc79848,x,ground(x,z)+1.35,z,18);bale.rotation.z=Math.PI/2;
      }
    }
  }

  private addLandmarks(track: Track, ground: (x:number,z:number)=>number) {
    const id=track.definition.id;
    if(id==='hongkong') {
      // Central's waterfront: a green-and-white ferry, the observation wheel,
      // and the triangular bracing of the Bank of China Tower inland.
      const ferry=new THREE.Group(); ferry.position.set(-97,-5,-177); ferry.rotation.y=1.25;
      shell(ferry,0x285b49,0,[[-18,1.4,2],[-14,7,3],[0,8,3],[14,7,3],[18,1.4,2]],0.65);
      panel(ferry,6.8,2.4,24,0xe9e1c9,4,0,0.45); panel(ferry,7.5,0.35,26,0x37674f,5.45,0,0.16);
      for(const side of [-1,1]) for(let z=-9;z<=9;z+=3) box(ferry,0.12,1.45,2.1,0x324a50,side*3.42,4.1,z);
      cylinder(ferry,0.85,1.05,2.2,0x374544,0,6.5,0,14); this.world.add(ferry);

      const wheel=new THREE.Group(); wheel.position.set(-43,-4.9,-163);
      box(wheel,20,1.2,8,0x858577,0,0.6,0);
      const centre=new THREE.Vector3(0,15,0);
      for(const side of [-1,1]) beam(wheel,new THREE.Vector3(side*5.4,1,2.5),centre,0.55,0.55,0xd7d6bb);
      for(let i=0;i<16;i++) {
        const a=i*Math.PI/8, b=(i+1)*Math.PI/8;
        const rim=new THREE.Vector3(12*Math.cos(a),15+12*Math.sin(a),0);
        beam(wheel,centre,rim,0.17,0.17,0xe6deca);
        beam(wheel,rim,new THREE.Vector3(12*Math.cos(b),15+12*Math.sin(b),0),0.4,0.4,0xdcdac3);
        box(wheel,1.6,1.5,1.55,0xb53332,rim.x,rim.y-0.9,rim.z);
      }
      this.world.add(wheel);

      const tower=new THREE.Group(); tower.position.set(8,ground(8,-60),-60);
      for(let tier=0;tier<3;tier++) {
        const width=14-tier*3, x=-tier*1.5, bottom=tier*12;
        box(tower,width,12,12,0x567481,x,bottom+6,0);
        for(const side of [-1,1]) beam(tower,new THREE.Vector3(x-side*width/2,bottom,6.1),new THREE.Vector3(x+side*width/2,bottom+12,6.1),0.34,0.34,0xd2d7ce);
      }
      cylinder(tower,0.12,0.24,8,0xc3c5bc,-3,40,1,8);this.world.add(tower);
      for(const [x,z,label] of [[-123,-110,'中環  CENTRAL'],[136,-107,'灣仔  WAN CHAI'],[103,158,'山頂  THE PEAK']] as const) {
        const sign=textSign(label,'#28604a','#f2efdb',15,3.5); sign.position.set(x,ground(x,z)+5,z);
        for(const side of [-6,6]) box(this.world,0.28,5.6,0.28,0x858e88,x+side,sign.position.y-2.6,z);
        this.world.add(sign);
      }
    }
    if (id==='falls' || id==='ruins') {
      const x=id==='falls'?-80:8, z=id==='falls'?-14:63;
      const lip=9, pool=-4.9;
      for (let i=0;i<6;i++) {
        const ledge=lip+Math.sin(i*1.6)*0.4;
        detailedProp(this.world,outcrop(3.4,ledge-pool,i*2),0xb7afa0,'cliff').position.set(x+i*2.3,pool,z-3.8);
        box(this.world,2.34,ledge-pool,0.7,i%2?0x89c9cc:0x6ab6bf,x+i*2.3,(ledge+pool)/2,z+0.3);
        box(this.world,2.7,0.25,3.5,0xb8e1df,x+i*2.3,pool+0.1,z+1.6);
      }
    }
    if (id==='cape') {
      const x=83,z=-144,y=ground(x,z);
      cylinder(this.world,8,13,6,0x60483d,x,y+2,z,9); cylinder(this.world,5.6,6.4,0.6,0xf07f27,x,y+5.2,z,9);
    }
    if (id==='canyon') {
      const p=track.crossing, g=new THREE.Group(); g.position.set(p.x-p.tz*23,p.y,p.z+p.tx*23); g.rotation.y=Math.atan2(-p.tz,p.tx);
      for(const side of [-4.1,4.1]) box(g,1.4,9,2.2,0x65442d,side,4.5,0);
      box(g,10,1.65,2.6,0x67432c,0,9,0); const board=textSign('GOLD MINE','#65432e','#f0cc80',8,1.8); board.position.set(0,9.2,-1.35); g.add(board); this.world.add(g);
    }
    if (id==='ruins') {
      const p=track.at(0.77), gate=new THREE.Group(); gate.position.set(p.x,p.y,p.z); gate.rotation.y=Math.atan2(p.tx,p.tz);
      for (const side of [-13.2,13.2]) for (let j=0;j<4;j++) box(gate,6-j*0.65,2.7,7-j*0.6,0x838368,side,j*2.7+1.35,0);
      box(gate,29,2.5,4.1,0xa09a76,0,11.7,0); this.world.add(gate);
    }
    if (id==='island') {
      for (const b of track.branches) for (let i=12;i<b.samples.length-12;i+=12) {
        const p=b.samples[i]; for(const side of [-1,1]) box(this.world,0.65,Math.max(3,p.y+6),0.65,0x614b38,p.x-side*p.tz*(b.width/2), (p.y-4)/2,p.z+side*p.tx*(b.width/2));
      }
    }
    const towns: Partial<Record<typeof id,number>> = {falls:0.98,canyon:0.93,alpine:0.8,cape:0.87,island:0.4,harbor:0.975};
    const start=towns[id]; if(start===undefined) return;
    for (let house=0; house<12; house++) {
      const p=track.at(start+Math.floor(house/2)*0.012), side=house%2?1:-1;
      const setback=id==='falls' && side===1?27:19.5;
      const x=p.x-side*p.tz*setback,z=p.z+side*p.tx*setback;
      if(track.nearest(x,z).distance<18 || ground(x,z)<-4) continue;
      const g=new THREE.Group(); g.position.set(x,ground(x,z)-0.2,z); g.rotation.y=Math.atan2(p.tx,p.tz);
      const height=id==='harbor'?10+house%4*3:5.4;
      detailedProp(g,new THREE.BoxGeometry(8,height,10),id==='harbor'?0x9996a1:house%2?0xe6b998:0xe3d7bb,id==='harbor'||id==='canyon'?'masonry':'timber').position.y=height/2;
      box(g,8.6,0.32,10.7,0x50463e,0,height-0.03,0);
      box(g,1,2.4,1.2,0x816353,2.4,height+1.4,-3.0);
      box(g,0.18,3.2,2.1,0x554b3f,side*4.04,1.6,0);
      if(id==='harbor' || id==='canyon') {
        box(g,8.7,1.4,10.5,house%2?0xb24433:0x48918c,0,height+0.6,0);
        const board=textSign(id==='harbor'?['東京','駅','ホテル'][house%3]:['STORE','SALOON','HOTEL'][house%3],id==='harbor'?'#294067':'#623b25',id==='harbor'?'#79efe8':'#efd19d',8,2);
        board.position.set(side*4.41,height-0.9,0); board.rotation.y=side*Math.PI/2; g.add(board);
        const awning=box(g,1.6,0.25,9,house%2?0xb54439:0xc8a259,side*4.6,4.05,0);awning.rotation.z=side*0.12;
        if(id==='harbor') {
          const neon=textSign(['ラーメン','東京駅','ホテル'][house%3],house%2?'#931f14':'#17385f',house%2?'#ffdb39':'#60eaf5',6.8,1.7);
          neon.position.set(side*4.42,6.3,1.0);neon.rotation.y=side*Math.PI/2;neon.rotation.z=Math.PI/2;g.add(neon);
        }
      } else for(const roofSide of [-1,1]) {
        const roof=box(g,5,0.6,11,id==='alpine'?0xecf1ee:0x794638,roofSide*2.1,height+1,0); roof.rotation.z=-roofSide*0.45;
      }
      for(const window of [-3,0,3]) box(g,0.14,1.4,1.35,0xedcf8b,side*4.02,3,window);
      this.world.add(g);
    }
  }

  private buildCrossing(track: Track) {
    const p = track.crossing, {kind,length,width} = CROSSINGS[track.definition.id];
    const crossing = new THREE.Group(); crossing.position.set(p.x,p.y+0.39,p.z);
    crossing.rotation.y = Math.atan2(-p.tz,p.tx); this.world.add(crossing);
    const model = this.movingObstacle;
    if (kind === 'train' || kind === 'cart' || kind==='tram') {
      for (const side of [-1.5,1.5]) box(crossing,0.22,0.16,144,0x746e62,side,0,0);
      if(kind==='tram') {
        box(crossing,6,0.1,144,0x666865,0,-0.11,0);
        panel(model,width,5.2,length,0x36714c,3.15,0,0.28);
        panel(model,width+0.12,0.3,length+0.16,0xe4d5a4,5.85,0,0.13);
        for(const side of [-1,1]) for(const y of [2.35,4.75]) {
          for(let bay=-4;bay<=4;bay+=2) box(model,0.13,1.1,1.55,0x293d42,side*width/2,y,bay);
          box(model,2.5,1.05,0.13,0x304649,0,y,side*length/2);
        }
        const board=textSign('上環  SHEUNG WAN','#efe5ca','#232a23',2.9,0.6);board.position.set(0,3.71,length/2+0.09);model.add(board);
        beam(model,new THREE.Vector3(0,5.96,-1.8),new THREE.Vector3(0,7.5,2.7),0.12,0.12,0x383c37);
      } else for (let z=-70;z<=70;z+=3) box(crossing,4.4,0.12,0.56,0x514636,0,-0.02,z);
      if (kind==='train') {
        panel(model,width,3.3,13,0x983f27,2.3,4.9,0.54); panel(model,width+0.18,0.48,13.2,0xdcad53,4.12,4.9,0.22);
        panel(model,width-0.4,1.5,3.7,0x303f43,4.2,8.3,0.25);
        detailedProp(model,new THREE.BoxGeometry(width,3.3,9),0xba8c68,'timber').position.set(0,2.3,-6.6);
        for(const side of [-1,1]) {
          for(let z=0;z<6;z+=0.7) box(model,0.12,1.1,0.24,0x413e38,side*width/2,2.8,z);
          for(let z=-10;z<-2;z+=2) box(model,0.12,3.45,0.17,0x544a40,side*width/2,2.3,z);
        }
        for(const z of [0.6,3.0]) cylinder(model,0.84,0.92,0.26,0x514943,0,4.48,z,18);
      } else if(kind==='cart') {
        box(model,width,2.5,length,0x70503a,0,1.95,0); cylinder(model,1,2,1.5,0x483e36,0,3.6,0,7);
      }
      for (const side of [-1.9,1.9]) for (const end of [-0.35,0.35]) cylinder(model,0.74,0.74,0.45,0x282c29,side,0.74,end*length,10).rotation.z=Math.PI/2;
    } else if (kind==='plane') {
      box(crossing,12,0.13,144,0x666971); for(let z=-60;z<=60;z+=12) box(crossing,0.6,0.1,4,0xf5e8c1,0,0.13,z);
      shell(model,0xdde2d9,1.25,[[-length/2,0.5,2.2],[-4,1.65,3.15],[0,2.3,3.5],[4.7,2.2,3.4],[length/2,0.45,2.3]],0.85);
      for(const side of [-1,1]) {
        const wing=panel(model,width*0.5,0.26,2.5,0xbec4c4,2.03,-0.4,0.12);wing.position.x=side*width*0.27;wing.rotation.y=side*0.28;
        for(let z=-4;z<4.5;z+=0.85) box(model,0.1,0.32,0.28,0x273e49,side*1.07,2.71,z);
      }
      box(model,4.6,0.4,1.4,0xe2ddc9,0,2.9,-5.7); box(model,0.42,2.8,2.2,0xbb463e,0,3.55,-5.9);
    } else if (kind==='hovercraft') {
      panel(model,width,1.5,length,0x303836,0.9,0,0.65);panel(model,4.6,1.1,8.2,0xd39c45,2.0,0,0.4);panel(model,3.5,1.5,3.5,0x3f6064,3.15,1.8,0.35);
      for (const side of [-1.6,1.6]) cylinder(model,1.2,1.2,0.65,0x565c50,side,2.9,-4.0,12).rotation.x=Math.PI/2;
    } else {
      const rock=detailedProp(model,new THREE.IcosahedronGeometry(width/2,2),kind==='avalanche'?0xf1f4ed:0xc1a387,kind==='avalanche'?'snow':'cliff');
      rock.position.y=width/2; rock.scale.z=length/width;
    }
    model.rotation.y=crossing.rotation.y; this.scene.add(model);
    this.placeObstacle(0);
  }

  private placeObstacle(time: number) {
    const p=this.track.crossing, distance=this.track.crossingOffset(time);
    this.movingObstacle.position.set(p.x-distance*p.tz,p.y+0.46,p.z+distance*p.tx);
    this.movingObstacle.visible=Math.abs(distance)<62;
    const kind=CROSSINGS[this.track.definition.id].kind;
    if (kind==='boulder' || kind==='avalanche') this.movingObstacle.children[0].rotation.x=distance/3;
  }

  setVehicle(vehicle: Vehicle) {
    if (!this.previewCar) return;
    const position = this.previewCar.position.clone(), rotation = this.previewCar.rotation.clone();
    this.world.remove(this.previewCar); disposeGroup(this.previewCar);
    this.previewCar = buildCar(vehicle.id, vehicle.color);
    this.previewCar.position.copy(position); this.previewCar.rotation.copy(rotation);
    this.world.add(this.previewCar);
    this.renderer.shadowMap.needsUpdate=true;
  }

  startRace(cars: Car[]) {
    disposeGroup(this.carGroup);
    this.previewCar.visible = false; this.overview = false;
    this.scene.background = new THREE.Color(this.track.definition.id==='harbor'?0x243041:0x687e78);
    this.lastParticle = cars.map(()=>0);
    this.renderer.shadowMap.needsUpdate=true;
    this.carMeshes = cars.map(car => {
      const mesh = buildCar(car.vehicle.id, car.vehicle.color);
      // Static world shadows stay cached. Cars use a contact shadow attached to the
      // rendered pose so a stale car silhouette can never remain on the road.
      mesh.traverse(o=>{o.castShadow=false;});
      const contact = new THREE.Mesh(new THREE.CircleGeometry(1,18),new THREE.MeshBasicMaterial({color:0x242421,transparent:true,opacity:0.36,depthWrite:false})); contact.name='contact';
      contact.rotation.x=-Math.PI/2; contact.position.y=0.015; contact.scale.set(1.85,car.vehicle.id==='bus'?4.35:2.85,1); mesh.add(contact);
      this.carGroup.add(mesh);
      if (car.isPlayer) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 3.9, 32), new THREE.MeshBasicMaterial({ color: car.grid === 5 ? 0x8fe7dc : 0xe4f451, transparent: true, opacity: 0.65, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; mesh.add(ring);
      }
      return mesh;
    });
    const player = cars.find(c => c.isPlayer)!;
    this.chaseAngles=[player.heading,cars[5].heading];
    this.target.set(player.x, 0, player.z);
    this.camera.position.set(player.x, 78, player.z + 66);
    this.secondCamera.position.set(cars[5].x, 78, cars[5].z + 66);
    this.secondTarget.set(cars[5].x, 0, cars[5].z);
  }

  toggleCamera() { this.overview = !this.overview; }

  resetCamera() {
    this.target.set(0, -4, 0); this.camera.position.set(240, 295, 325).multiplyScalar(this.worldScale);
  }

  private chaseCamera(car: Car, camera: THREE.PerspectiveCamera, target: THREE.Vector3, view:number, dt:number) {
    const pose=this.carMeshes[car.grid].position, road=this.track.nearest(pose.x,pose.z,car.progress);
    const ahead=this.track.at(road.progress+8/this.track.length,road.branch);
    const turn=Math.atan2(ahead.tx,ahead.tz)-this.chaseAngles[view];
    this.chaseAngles[view]+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*5));
    const dx=Math.sin(this.chaseAngles[view]),dz=Math.cos(this.chaseAngles[view]),zoom=Math.max(1,0.9/camera.aspect);
    target.set(pose.x+dx*8,pose.y,pose.z+dz*8);
    camera.position.set(target.x-dx*42*zoom,pose.y+61*zoom,target.z-dz*42*zoom);
  }

  update(dt: number, time: number, cars?: Car[], running = false, splitScreen = false, playerIndex = 4, blend = 1, raceTime = 0) {
    this.placeObstacle(cars ? raceTime : time);
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const verticalSplit = splitScreen && w < 700;
    this.camera.aspect = (splitScreen && !verticalSplit ? w / 2 : w) / (verticalSplit ? h / 2 : h);
    this.camera.updateProjectionMatrix();
    if (!cars) {
      const aspect = this.camera.aspect;
      const scale = this.worldScale * Math.max(1, 1.2 / Math.max(aspect, 0.6));
      this.cameraPosition.set((220 + Math.sin(time * 0.08) * 20) * scale, 290 * scale, 310 * scale);
      this.camera.position.lerp(this.cameraPosition, 1 - Math.exp(-dt * 3));
      this.target.lerp(new THREE.Vector3(0, -3, 0), 1 - Math.exp(-dt * 4));
    } else {
      const player = cars[playerIndex];
      cars.forEach((car, i) => {
        const mesh = this.carMeshes[i]; if (!mesh) return;
        const x=THREE.MathUtils.lerp(car.previousX,car.x,blend), z=THREE.MathUtils.lerp(car.previousZ,car.z,blend);
        const road = this.track.nearest(x,z,car.progress);
        const height=THREE.MathUtils.lerp(car.previousHeight,car.roadHeight,blend);
        const support=this.track.supportHeight(x,z,height+0.55);
        const dx=x-mesh.position.x,dz=z-mesh.position.z;
        if(running && Math.hypot(dx,dz)<14) {
          const distance=dx*Math.sin(car.heading)+dz*Math.cos(car.heading);
          for(const axle of mesh.children) if(axle.name==='axle') axle.rotation.x+=distance/axle.position.y;
        }
        mesh.position.set(x, height + 0.28, z);
        mesh.getObjectByName('contact')!.position.y=support-height+0.015;
        const turn=car.heading-car.previousHeading;
        mesh.rotation.order = 'YXZ'; mesh.rotation.y = car.previousHeading+Math.atan2(Math.sin(turn),Math.cos(turn))*blend;
        const forward = Math.sin(car.heading) * road.tx + Math.cos(car.heading) * road.tz;
        mesh.rotation.x = road.onRoad && Math.abs(support-road.y)<1 ? -Math.atan(road.slope * forward)/(1+Math.max(0,height-support)) : 0;
        mesh.rotation.z = car.drifting ? Math.sin(time * 8) * 0.035 : 0;
        const flame = mesh.getObjectByName('flame')!;
        flame.visible = car.boosting && running; flame.scale.z = 0.7 + Math.sin(time * 60) * 0.3;
        if (running && (car.offRoad || car.drifting) && Math.abs(car.speed) > 8 && time - this.lastParticle[i] > 0.09) {
          this.emitParticle(car); this.lastParticle[i] = time;
        }
      });
      const portraitZoom = Math.max(1, 0.9 / this.camera.aspect);
      if (this.overview) {
        this.cameraPosition.set(220, 310, 320).multiplyScalar(portraitZoom * this.worldScale);
        this.target.lerp(new THREE.Vector3(0, 0, 0), 1 - Math.exp(-dt * 4));
      } else {
        this.chaseCamera(player,this.camera,this.target,0,dt);
      }
      if (this.overview) this.camera.position.lerp(this.cameraPosition, 1 - Math.exp(-dt * 4));
    }
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt; p.mesh.visible = p.life > 0;
      p.mesh.position.x += p.vx * dt; p.mesh.position.z += p.vz * dt; p.mesh.position.y += dt;
      p.mesh.scale.addScalar(dt * 1.6);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.life / p.maxLife) * 0.42;
    }
    this.camera.lookAt(this.target);
    if (splitScreen && cars) {
      this.renderer.setScissorTest(true);
      const vw = verticalSplit ? w : w / 2, vh = verticalSplit ? h / 2 : h;
      this.renderer.setViewport(0, verticalSplit ? h / 2 : 0, vw, vh);
      this.renderer.setScissor(0, verticalSplit ? h / 2 : 0, vw, vh);
      this.renderer.render(this.scene, this.camera);
      const second = cars[5];
      this.secondCamera.aspect = this.camera.aspect; this.secondCamera.updateProjectionMatrix();
      this.chaseCamera(second,this.secondCamera,this.secondTarget,1,dt);
      this.secondCamera.lookAt(this.secondTarget);
      this.renderer.setViewport(verticalSplit ? 0 : w / 2, 0, vw, vh);
      this.renderer.setScissor(verticalSplit ? 0 : w / 2, 0, vw, vh);
      this.renderer.render(this.scene, this.secondCamera);
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, w, h);
    } else {
      this.renderer.setViewport(0, 0, w, h);
      this.renderer.render(this.scene, this.camera);
    }
  }

  private emitParticle(car: Car) {
    const p = this.particles[this.particleCursor++ % this.particles.length];
    p.maxLife = p.life = 0.16 + Math.random() * 0.16;
    p.mesh.position.set(car.x - Math.sin(car.heading) * 2.8, this.carMeshes[car.grid].position.y + 0.35, car.z - Math.cos(car.heading) * 2.8);
    p.vx = (Math.random() - 0.5) * 4; p.vz = (Math.random() - 0.5) * 4;
    p.mesh.scale.setScalar(0.4 + Math.random() * 0.4); p.mesh.visible = true;
    (p.mesh.material as THREE.MeshBasicMaterial).color.set(car.boosting ? 0x9ce8c4 : this.track.definition.terrain);
  }
}
