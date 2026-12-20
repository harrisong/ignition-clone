import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CROSSINGS, ROAD_WIDTH, surfaceAt, type Surface, type Vehicle, type VehicleId } from './config';
import { makeLandscape } from './landscape';
import { surfaceTexture } from './surface-texture';
import { Car } from './physics';
import { Track, type TrackPoint } from './track';

const materials = new Map<string, THREE.MeshStandardMaterial>();
function material(color: number, roughness = 0.85) {
  const key = `${color}:${roughness}`;
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness, flatShading: true }));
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

// Cross-sections run tail to nose. Sloped glass and tapered fenders stay legible overhead.
function shell(parent: THREE.Group, color: number, floor: number, sections: [number, number, number][]) {
  const vertices: number[] = [], indices: number[] = [];
  sections.forEach(([z, width, roof], i) => {
    vertices.push(-width / 2, floor, z, -width * 0.44, roof, z, width * 0.44, roof, z, width / 2, floor, z);
    if (i === 0) return;
    for (let j = 0; j < 4; j++) {
      const a = (i - 1) * 4 + j, b = (i - 1) * 4 + (j + 1) % 4;
      indices.push(a, a + 4, b, b, a + 4, b + 4);
    }
  });
  const n = sections.length * 4 - 4;
  indices.push(0, 1, 2, 0, 2, 3, n, n + 2, n + 1, n, n + 3, n + 2);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material(color)); mesh.castShadow = true; parent.add(mesh);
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
  shell(body, id === 'smoke' ? 0x323232 : hood, 0.78, [[-half, width * (curved ? 0.7 : 0.91), curved ? 1.31 : 1.64], [-half * 0.64, width, 1.83], [half * 0.52, width, 1.83], [half, width * (curved ? 0.68 : 0.93), curved ? 1.27 : 1.67]]);
  for (const end of [-1, 1]) box(body, width * 0.95, 0.23, 0.2, chrome, 0, 1.0, end * half);
  if (id === 'bus') {
    box(group, 3.35, 2.25, 7.4, color, 0, 2.75, -0.2);
    box(group, 2.9, 1.15, 0.08, 0x324e58, 0, 2.95, 3.55);
    for (const x of [-1.7, 1.7]) {
      box(group, 0.06, 0.22, 7.2, 0x313b36, x, 1.95, -0.2);
      for (let i = 0; i < 5; i++) box(group, 0.08, 1.0, 1.02, 0x334f59, x, 3.03, -2.8 + i * 1.35);
    }
    box(group, 3.5, 0.18, 7.65, 0xffca57, 0, 3.95, -0.2);
  } else if (id === 'smoke') {
    box(body, 2.3, 1.12, 2.3, color, 0, 2.0, 2.15);
    box(body, 3.0, 1.6, 2.15, color, 0, 2.45, -0.05);
    box(body, 2.65, 0.84, 0.12, glass, 0, 2.93, 1.07);
    box(body, 3.15, 0.25, 2.35, 0xf0ae24, 0, 3.37, -0.05);
    for (const side of [-1, 1]) cylinder(body, 0.18, 0.18, 2.65, chrome, side * 1.37, 2.88, -1.35);
    cylinder(body, 0.82, 0.82, 0.16, 0x202626, 0, 1.91, -2.5);
  } else if (lifted) {
    box(body, width * 0.91, 1.15, 2.95, glass, 0, 2.28, -0.62);
    box(body, width * 0.97, 0.28, 3.08, id === 'evac' ? 0xdcc9a0 : color, 0, 2.97, -0.62);
    for (const side of [-1, 1]) box(body, 0.18, 1.12, 1.24, color, side * width * 0.44, 2.26, -1.45);
    if (id === 'evac') {
      box(body, 1.65, 0.04, 0.53, 0xa82c24, 0, 3.13, -0.62);
      box(body, 0.54, 0.05, 1.66, 0xa82c24, 0, 3.14, -0.62);
    } else box(body, 2.84, 0.45, 1.2, 0x202327, 0, 2.0, -2.32);
  } else {
    const compact = id === 'buggy', top = compact || id === 'bug' ? 2.95 : 2.68;
    const roofLength = compact ? 2.1 : curved ? 1.35 : 1.85;
    const roofColor = compact ? 0xf5eedb : id === 'redneck' ? 0x231d1a : color;
    shell(body, glass, 1.7, [[-half * 0.85, 2.52, 1.78], [-0.38 - roofLength / 2, 2.65, top], [-0.38 + roofLength / 2, 2.63, top], [half * 0.48, 2.72, 1.8]]);
    if (curved) {
      shell(body, color, top - 0.08, [[-1.18, 1.72, top], [-0.75, 2.3, top + 0.23], [-0.08, 2.35, top + 0.27], [0.42, 1.96, top]]);
    } else box(body, 2.36, 0.15, roofLength, roofColor, 0, top, -0.38);
    for (const side of [-1, 1]) {
      const pillar = box(body, 0.12, top - 1.65, 0.14, roofColor, side * 1.25, (top + 1.7) / 2, -0.46);
      pillar.rotation.z = side * 0.14;
    }
    if (curved) {
      for (const side of [-1, 1]) for (const end of [-1, 1]) {
        const fender = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), material(color));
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
  for (const x of [-width / 2, width / 2]) for (const z of id === 'smoke' ? [-2.83, -1.34, 2.45] : [-length * 0.31, length * 0.31]) {
    const tread = id === 'monster' ? 1.0 : 0.61;
    const wheel = cylinder(group, wheelSize, wheelSize, tread, 0x202426, x, wheelSize, z, 12);
    wheel.rotation.z = Math.PI / 2;
    const hub = cylinder(group, wheelSize * 0.49, wheelSize * 0.49, tread + 0.04, chrome, x, wheelSize, z, 8);
    hub.rotation.z = Math.PI / 2;
  }
  for (const x of [-width * 0.32, width * 0.32]) {
    box(body, 0.56, 0.3, 0.12, 0xfff4c0, x, curved ? 1.22 : 1.5, half);
    box(body, 0.48, 0.25, 0.12, 0xce4335, x, 1.29, -half);
  }
  if (!curved) {
    box(body, width * 0.45, 0.4, 0.1, 0x252a2b, 0, 1.42, half + 0.03);
    for (let i = -2; i <= 2; i++) box(body, 0.085, 0.34, 0.035, chrome, i * 0.22, 1.42, half + 0.09);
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
    this.light.color.set(def.id === 'harbor' ? 0xc5e6ff : 0xffe1ac);
    this.light.intensity=def.id==='harbor'?1.35:3.0;
    this.skyLight.intensity=def.id==='harbor'?1.3:2.1;
    const rand = randomGenerator(138 + def.id.length);
    const radiusX = track.extentX * 1.42, radiusZ = track.extentZ * 1.42;
    this.worldScale = Math.max(radiusX / 187, radiusZ / 155);
    const shadowSpan = Math.max(radiusX, radiusZ);
    Object.assign(this.light.shadow.camera, { left: -shadowSpan, right: shadowSpan, top: shadowSpan, bottom: -shadowSpan, far: 1000 });
    this.light.position.set(-220, 420, 160); this.light.shadow.camera.updateProjectionMatrix();
    const landscape = makeLandscape(track); this.world.add(landscape.ground, landscape.water);
    const surfaceColors: Record<Surface,number> = {tarmac:0x454849,dirt:def.id==='canyon'?0xae774c:0x94724a,wood:0x846342,snow:0xb9cbce,cinder:0x594844};
    this.world.add(ribbon(track.samples, ROAD_WIDTH + 2, 0.12, def.rock));
    let first = 0;
    for (let i=1;i<=track.count;i++) {
      const surface = surfaceAt(def.id,first/track.count);
      if (i<track.count && surfaceAt(def.id,i/track.count)===surface) continue;
      const section = track.samples.slice(first,i); section.push(track.samples[i%track.count]);
      this.world.add(ribbon(section,ROAD_WIDTH,0.26,surfaceColors[surface],false,surface)); first=i;
    }
    for (const b of track.branches) {
      const surface = def.id==='ruins'?'wood':def.id==='alpine'?'snow':def.id==='harbor'?'tarmac':'dirt';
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
      if (surface === 'tarmac') { marker.updateMatrix(); dashes.setMatrixAt(dashCount++, marker.matrix); }
      const bed = landscape.heightAt(p.x,p.z);
      if (p.y-bed > 4) {
        for (const side of [-9, 9]) box(this.world, 1.1, p.y-bed+1, 1.1, def.rock, p.x - side * p.tz, (p.y+bed-1)/2, p.z + side * p.tx);
      }
      if (surface==='wood') {
        for (let plank=0; plank<5; plank++) {
          const q=track.at((i+plank/5)/segments);
          const seam=box(this.world,ROAD_WIDTH,0.1,0.18,0x594938,q.x,q.y+0.32,q.z); seam.rotation.y=Math.atan2(q.tx,q.tz);
        }
      }
    }
    dashes.count=dashCount;
    this.world.add(dashes);

    const start = track.at(0);
    const gate = new THREE.Group(); gate.position.set(start.x, start.y + 0.3, start.z); gate.rotation.y = Math.atan2(start.tx, start.tz);
    for (let x = 0; x < 10; x++) for (let z = 0; z < 3; z++) box(gate, ROAD_WIDTH / 10, 0.015, 1.4, (x + z) % 2 ? 0xeff0db : 0x283638, (x - 4.5) * ROAD_WIDTH / 10, 0.03, (z - 1) * 1.4);
    for (const side of [-1, 1]) {
      box(gate, 0.8, 10, 0.8, 0x303c3a, side * 12, 5, 0);
      box(gate, 2, 1, 2, 0xd6c097, side * 12, 0.5, 0);
    }
    box(gate, 25.5, 4.5, 1, 0x222e2d, 0, 10.1, 0);
    const sign = textSign('IGNITION', '#222e2d', '#e4f451', 22, 4.4); sign.position.set(0, 10.1, 0.53); gate.add(sign);
    const backSign = sign.clone(); backSign.rotation.y = Math.PI; backSign.position.z = -0.53; gate.add(backSign);
    this.world.add(gate);

    // Hand-built scenery, distributed deterministically clear of the road.
    for (let i = 0; i < 270; i++) {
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
          cylinder(prop, 2 + rand() * 3, 4 + rand() * 4, height, def.rock, 0, height / 2, 0, 5);
          cylinder(prop, 1.5, 3, height * 0.35, 0xc78451, 0, height + height * 0.1, 0, 5);
        }
      } else if (def.id === 'falls' && x > 128 && rand() > 0.55) {
        box(prop, 6, 4, 9, 0x913d2f, 0, 2, 0);
        for (const side of [-1, 1]) {
          const roof = box(prop, 3.8, 0.4, 10, 0x514842, side * 1.6, 4.8, 0); roof.rotation.z = -side * 0.48;
        }
        box(prop, 2.4, 3.0, 0.1, 0xe0d8b7, 0, 1.5, 4.52);
      } else if (def.id === 'alpine' || def.id === 'falls') {
        cylinder(prop, 0.6, 0.8, 5, 0x635348, 0, 2.5, 0);
        for (let j = 0; j < 3; j++) cylinder(prop, 0, 4.5 - j, 6, j === 2 ? 0x507967 : 0x365d50, 0, 5 + j * 2.5, 0);
        if (def.id === 'alpine') cylinder(prop, 0, 2.15, 3.5, 0xe0e8d9, 0, 11, 0);
      } else if (def.id === 'harbor') {
        const height = 5 + rand() * 13;
        box(prop, 7, height, 11, 0x384450, 0, height / 2, 0);
        for (let floor = 2; floor < height; floor += 2.8) box(prop, 7.1, 0.5, 11.1, floor < 4 ? def.accent : 0xa9bbaf, 0, floor, 0);
      } else if (def.id === 'ruins' && rand()>0.78) {
        for (let tier = 0; tier < 4; tier++) box(prop, 11 - tier * 2, 2, 11 - tier * 2, def.rock, 0, 1 + tier * 2, 0);
      } else if (def.id === 'island' || def.id==='ruins') {
        cylinder(prop, 0.48, 0.76, 8, 0x826543, 0, 4.5, 0);
        for (let leaf = 0; leaf < 5; leaf++) {
          const angle = leaf * Math.PI * 2 / 5;
          const frond = box(prop, 1.3, 0.45, 4.8, 0x477647, Math.sin(angle) * 1.9, 8.3, Math.cos(angle) * 1.9); frond.rotation.y = angle;
        }
      } else {
        cylinder(prop, 1.3, 6.5, 4.5, def.rock, 0, 2.25, 0, 6);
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
        cylinder(this.world, 7, 12, h, def.rock, x, h / 2, z, 5);
        cylinder(this.world, 5, 7.5, 2, 0xddab73, x, h + 1, z, 5);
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

  private addLandmarks(track: Track, ground: (x:number,z:number)=>number) {
    const id=track.definition.id;
    if (id==='falls' || id==='ruins') {
      const x=id==='falls'?-80:8, z=id==='falls'?-14:63;
      const lip=9, pool=-4.9;
      for (let i=0;i<6;i++) {
        const ledge=lip+Math.sin(i*1.6)*0.4;
        box(this.world,2.5,ledge-pool,5.7,0x615d50,x+i*2.3,(ledge+pool)/2,z-2.8);
        box(this.world,2.34,ledge-pool,0.7,i%2?0x89c9cc:0x6ab6bf,x+i*2.3,(ledge+pool)/2,z+0.3);
        box(this.world,2.7,0.25,3.5,0xb8e1df,x+i*2.3,pool+0.1,z+1.6);
      }
    }
    if (id==='cape') {
      const x=92,z=-103,y=ground(x,z);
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
    const towns: Partial<Record<typeof id,number>> = {canyon:0.93,alpine:0.8,cape:0.87,island:0.4,harbor:0.14};
    const start=towns[id]; if(start===undefined) return;
    for (let house=0; house<12; house++) {
      const p=track.at(start+Math.floor(house/2)*0.012), side=house%2?1:-1;
      const x=p.x-side*p.tz*22,z=p.z+side*p.tx*22;
      if(track.nearest(x,z).distance<18 || ground(x,z)<-4) continue;
      const g=new THREE.Group(); g.position.set(x,ground(x,z)-0.2,z); g.rotation.y=Math.atan2(p.tx,p.tz);
      const height=id==='harbor'?10+house%4*3:5.4;
      box(g,8,height,10,id==='harbor'?0x44505d:house%2?0xa26c49:0xcdac77,0,height/2,0);
      if(id==='harbor' || id==='canyon') {
        box(g,8.7,1.4,10.5,house%2?0xb24433:0x48918c,0,height+0.6,0);
        const board=textSign(id==='harbor'?['東京','駅','ホテル'][house%3]:['STORE','SALOON','HOTEL'][house%3],id==='harbor'?'#294067':'#623b25',id==='harbor'?'#79efe8':'#efd19d',8,2);
        board.position.set(side*4.07,height-0.9,0); board.rotation.y=side*Math.PI/2; g.add(board);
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
    if (kind === 'train' || kind === 'cart') {
      for (const side of [-1.5,1.5]) box(crossing,0.22,0.16,144,0x746e62,side,0,0);
      for (let z=-70;z<=70;z+=3) box(crossing,4.4,0.12,0.56,0x514636,0,-0.02,z);
      if (kind==='train') {
        box(model,width,3.3,13,0x983f27,0,2.3,4.9); box(model,width+0.18,0.48,13.2,0xdcad53,0,4.12,4.9);
        box(model,width-0.4,1.5,3.7,0x303f43,0,4.2,8.3);
        box(model,width,3.3,9,0x7a5437,0,2.3,-6.6);
      } else {
        box(model,width,2.5,length,0x70503a,0,1.95,0); cylinder(model,1,2,1.5,0x483e36,0,3.6,0,7);
      }
      for (const side of [-1.9,1.9]) for (const end of [-0.35,0.35]) cylinder(model,0.74,0.74,0.45,0x282c29,side,0.74,end*length,10).rotation.z=Math.PI/2;
    } else if (kind==='plane') {
      box(crossing,12,0.13,144,0x666971); for(let z=-60;z<=60;z+=12) box(crossing,0.6,0.1,4,0xf5e8c1,0,0.13,z);
      box(model,2.3,2.1,length,0xdde2d9,0,2.4,0); box(model,width,0.4,3,0xdce1d7,0,2.5,0);
      box(model,4.6,0.4,1.4,0xe2ddc9,0,2.9,-5.7); box(model,0.42,2.8,2.2,0xbb463e,0,3.55,-5.9);
    } else if (kind==='hovercraft') {
      box(model,width,1.2,length,0x303836,0,0.9,0); box(model,4.6,1.1,8.2,0xd39c45,0,2.0,0); box(model,3.5,1.5,3.5,0x3f6064,0,3.15,1.8);
      for (const side of [-1.6,1.6]) cylinder(model,1.2,1.2,0.65,0x565c50,side,2.9,-4.0,12).rotation.x=Math.PI/2;
    } else {
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(width/2,0),material(kind==='avalanche'?0xd9e5df:0x735b46));
      rock.position.y=width/2; rock.scale.z=length/width; model.add(rock);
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
    this.target.set(player.x, 0, player.z);
    this.camera.position.set(player.x, 78, player.z + 66);
    this.secondCamera.position.set(cars[5].x, 78, cars[5].z + 66);
    this.secondTarget.set(cars[5].x, 0, cars[5].z);
  }

  toggleCamera() { this.overview = !this.overview; }

  resetCamera() {
    this.target.set(0, -4, 0); this.camera.position.set(240, 295, 325).multiplyScalar(this.worldScale);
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
        const height=Math.max(road.y,THREE.MathUtils.lerp(car.previousHeight,car.roadHeight,blend));
        mesh.position.set(x, height + 0.45, z);
        mesh.getObjectByName('contact')!.position.y=road.y-height+0.015;
        const turn=car.heading-car.previousHeading;
        mesh.rotation.order = 'YXZ'; mesh.rotation.y = car.previousHeading+Math.atan2(Math.sin(turn),Math.cos(turn))*blend;
        const forward = Math.sin(car.heading) * road.tx + Math.cos(car.heading) * road.tz;
        mesh.rotation.x = -Math.atan(road.slope * forward) / (1 + height-road.y);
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
        const pose = this.carMeshes[playerIndex].position;
        this.target.copy(pose).addScaledVector(new THREE.Vector3(player.vx,0,player.vz),0.18);
        this.cameraPosition.copy(this.target).add(new THREE.Vector3(0,62*portraitZoom,44*portraitZoom));
      }
      if (this.overview) this.camera.position.lerp(this.cameraPosition, 1 - Math.exp(-dt * 4));
      else this.camera.position.copy(this.cameraPosition);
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
      const second = cars[5], zoom = Math.max(1, 0.9 / this.camera.aspect);
      this.secondCamera.aspect = this.camera.aspect; this.secondCamera.updateProjectionMatrix();
      this.secondTarget.copy(this.carMeshes[5].position).addScaledVector(new THREE.Vector3(second.vx,0,second.vz),0.18);
      this.secondCamera.position.copy(this.secondTarget).add(new THREE.Vector3(0,62*zoom,44*zoom));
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
