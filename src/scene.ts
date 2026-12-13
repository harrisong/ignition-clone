import * as THREE from 'three';
import { OPPONENT_COLORS, ROAD_WIDTH, type Vehicle, type VehicleId } from './config';
import { Car } from './physics';
import { Track } from './track';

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

export function buildCar(id: VehicleId, color: number): THREE.Group {
  const group = new THREE.Group();
  const bus = id === 'bus', buggy = id === 'buggy';
  const length = bus ? 8.3 : buggy ? 5.3 : 6.3;
  const width = bus ? 3.5 : 3.1;
  box(group, width, 1.05, length, color, 0, 1.35, 0);
  box(group, width + 0.15, 0.4, length + 0.3, 0x293434, 0, 0.82, 0);
  if (buggy) {
    box(group, 2.2, 0.65, 2.1, 0x25353a, 0, 2.1, -0.2);
    box(group, 2.35, 0.22, 2.4, color, 0, 2.8, -0.4);
    for (const x of [-1, 1]) for (const z of [-1.35, 0.5]) box(group, 0.16, 1.0, 0.16, 0x333d3c, x, 2.25, z);
    box(group, 3.7, 0.22, 0.85, color, 0, 2.2, -2.4);
    box(group, 0.6, 0.08, 2.0, 0x36443e, 0, 1.92, 1.5);
  } else if (bus) {
    box(group, 3.35, 2.25, 7.4, color, 0, 2.75, -0.2);
    box(group, 2.9, 1.15, 0.08, 0x324e58, 0, 2.95, 3.55);
    for (const x of [-1.7, 1.7]) {
      box(group, 0.06, 0.22, 7.2, 0x313b36, x, 1.95, -0.2);
      for (let i = 0; i < 5; i++) box(group, 0.08, 1.0, 1.02, 0x334f59, x, 3.03, -2.8 + i * 1.35);
    }
    box(group, 3.5, 0.18, 7.65, 0xffca57, 0, 3.95, -0.2);
  } else {
    box(group, 2.7, 1.0, 3.2, 0x243c47, 0, 2.1, -0.25);
    box(group, 2.7, 0.16, 2.1, color, 0, 2.68, -0.45);
    box(group, 3.15, 0.55, 2.1, 0x26343a, 0, 1.4, -0.3);
    box(group, 1.0, 0.35, 0.6, 0xf24d4d, -0.65, 2.95, -0.35);
    box(group, 1.0, 0.35, 0.6, 0x64bffc, 0.65, 2.95, -0.35);
  }
  for (const x of [-width / 2 - 0.2, width / 2 + 0.2]) for (const z of [-length * 0.31, length * 0.31]) {
    const wheel = cylinder(group, buggy ? 0.92 : 0.8, buggy ? 0.92 : 0.8, 0.65, 0x202829, x, 0.85, z, 10);
    wheel.rotation.z = Math.PI / 2;
    const hub = cylinder(group, 0.4, 0.4, 0.7, 0x85918c, x, 0.85, z, 8);
    hub.rotation.z = Math.PI / 2;
  }
  for (const x of [-width * 0.32, width * 0.32]) {
    box(group, 0.65, 0.3, 0.12, 0xfff4c0, x, 1.5, length / 2 + 0.02);
    box(group, 0.5, 0.25, 0.12, 0xe86243, x, 1.4, -length / 2 - 0.02);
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

function ribbon(track: Track, width: number, y: number, color: number, offset = 0) {
  const vertices: number[] = [], indices: number[] = [];
  for (let i = 0; i <= track.count; i++) {
    const p = track.samples[i % track.count];
    for (const edge of [-1, 1]) {
      const d = offset + edge * width / 2;
      vertices.push(p.x - p.tz * d, y, p.z + p.tx * d);
    }
    if (i < track.count) {
      const n = i * 2;
      indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material(color)); mesh.receiveShadow = true;
  // The route winds clockwise; render both faces to support every custom route.
  mesh.material.side = THREE.DoubleSide;
  return mesh;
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
      object.geometry.dispose();
      const mats = Array.isArray(object.material) ? object.material : [object.material];
      mats.forEach(mat => { if (mat instanceof THREE.MeshBasicMaterial) { mat.map?.dispose(); mat.dispose(); } });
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
  private lastParticle = 0;
  private target = new THREE.Vector3();
  private cameraPosition = new THREE.Vector3();
  private light: THREE.DirectionalLight;
  private track!: Track;
  private previewCar!: THREE.Group;
  private overview = false;
  private secondCamera = new THREE.PerspectiveCamera(39, 1, 0.5, 1800);
  private secondTarget = new THREE.Vector3();
  private resizeObserver: ResizeObserver;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.renderer.setClearColor(0x171d1e, 0);
    container.appendChild(this.renderer.domElement);
    this.scene.add(new THREE.HemisphereLight(0xe5f0e9, 0x61564b, 2.6));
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

  loadTrack(track: Track, vehicle: Vehicle) {
    this.track = track;
    disposeGroup(this.world); disposeGroup(this.carGroup);
    this.carMeshes = [];
    this.particles.forEach(p => { p.life = 0; p.mesh.visible = false; });
    const def = track.definition;
    this.light.color.set(def.id === 'harbor' ? 0xc5e6ff : 0xffe1ac);
    const rand = randomGenerator(138 + def.id.length);
    const base = cylinder(this.world, 171, 158, 15, def.rock, 0, -8, 0, 52);
    base.scale.set(1.09, 1, 0.74);
    const ground = cylinder(this.world, 171, 172, 2, def.terrain, 0, -0.9, 0, 52);
    ground.scale.set(1.09, 1, 0.74);
    const lower = cylinder(this.world, 154, 142, 8, def.rock, 0, -19, 0, 32);
    lower.scale.set(1.13, 1, 0.76);
    this.world.add(ribbon(track, ROAD_WIDTH + 4, 0.18, def.id === 'canyon' ? 0xdbc095 : 0x9da993));
    this.world.add(ribbon(track, ROAD_WIDTH, 0.24, def.road));
    for (const side of [-1, 1]) this.world.add(ribbon(track, 0.35, 0.27, 0xe4dfc5, side * (ROAD_WIDTH / 2 - 0.75)));
    const segments = Math.floor(track.length / 4);
    for (let i = 0; i < segments; i++) {
      const p = track.at(i / segments);
      for (const side of [-1, 1]) {
        const curb = box(this.world, 1.05, 0.3, track.length / segments + 0.1, i % 2 ? 0xe8dec3 : 0xb9614d,
          p.x - p.tz * side * ROAD_WIDTH / 2, 0.3, p.z + p.tx * side * ROAD_WIDTH / 2);
        curb.rotation.y = Math.atan2(p.tx, p.tz);
      }
      if (i % 4 === 0) {
        const dash = box(this.world, 0.32, 0.015, 3.8, 0xcebb7f, p.x, 0.28, p.z);
        dash.rotation.y = Math.atan2(p.tx, p.tz); dash.castShadow = false;
      }
    }

    const start = track.at(0);
    const gate = new THREE.Group(); gate.position.set(start.x, 0.3, start.z); gate.rotation.y = Math.atan2(start.tx, start.tz);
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
    for (let i = 0; i < 135; i++) {
      const x = (rand() - 0.5) * 350, z = (rand() - 0.5) * 232;
      if ((x / 173) ** 2 + (z / 114) ** 2 > 0.94 || track.nearest(x, z).distance < 19) continue;
      const scale = 0.65 + rand() * 1.4;
      const prop = new THREE.Group(); prop.position.set(x, 0.1, z); prop.rotation.y = rand() * Math.PI * 2;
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
      } else if (def.id === 'alpine') {
        cylinder(prop, 0.6, 0.8, 5, 0x635348, 0, 2.5, 0);
        for (let j = 0; j < 3; j++) cylinder(prop, 0, 4.5 - j, 6, j === 2 ? 0x507967 : 0x365d50, 0, 5 + j * 2.5, 0);
        if (rand() > 0.6) cylinder(prop, 0, 1.5, 2.5, 0xe0e8d9, 0, 11, 0);
      } else {
        const colors = [0xbe7655, 0x487d83, 0xbfad61, 0x6c8491];
        const color = colors[Math.floor(rand() * colors.length)];
        box(prop, 6, 4, 12, color, 0, 2, 0);
        for (const side of [-1, 1]) for (let k = 0; k < 6; k++) box(prop, 0.12, 3.5, 0.2, 0x394f54, side * 3.01, 2, -5 + k * 2);
        if (rand() > 0.7) box(prop, 6, 4, 12, 0x8c9d98, 0, 6.1, 0);
      }
      prop.scale.setScalar(scale); this.world.add(prop);
    }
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
      g.position.set(p.x - p.tz * 15, 0, p.z + p.tx * 15);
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
    this.previewCar = buildCar(vehicle.id, vehicle.color);
    const p = track.at(0.018); this.previewCar.position.set(p.x, 0.4, p.z); this.previewCar.rotation.y = Math.atan2(p.tx, p.tz);
    this.world.add(this.previewCar);
    this.resetCamera();
  }

  setVehicle(vehicle: Vehicle) {
    if (!this.previewCar) return;
    const position = this.previewCar.position.clone(), rotation = this.previewCar.rotation.clone();
    this.world.remove(this.previewCar); disposeGroup(this.previewCar);
    this.previewCar = buildCar(vehicle.id, vehicle.color);
    this.previewCar.position.copy(position); this.previewCar.rotation.copy(rotation);
    this.world.add(this.previewCar);
  }

  startRace(cars: Car[]) {
    disposeGroup(this.carGroup);
    this.previewCar.visible = false; this.overview = false;
    this.carMeshes = cars.map((car, i) => {
      const mesh = buildCar(car.vehicle.id, car.isPlayer ? car.vehicle.color : OPPONENT_COLORS[i % OPPONENT_COLORS.length]);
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
    this.target.set(0, -4, 0); this.camera.position.set(240, 295, 325);
  }

  update(dt: number, time: number, cars?: Car[], running = false, splitScreen = false, playerIndex = 4) {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const verticalSplit = splitScreen && w < 700;
    this.camera.aspect = (splitScreen && !verticalSplit ? w / 2 : w) / (verticalSplit ? h / 2 : h);
    this.camera.updateProjectionMatrix();
    if (!cars) {
      const aspect = this.camera.aspect;
      const scale = aspect < 1.2 ? 1.2 / Math.max(aspect, 0.6) : 1;
      this.cameraPosition.set((220 + Math.sin(time * 0.08) * 20) * scale, 290 * scale, 310 * scale);
      this.camera.position.lerp(this.cameraPosition, 1 - Math.exp(-dt * 3));
      this.target.lerp(new THREE.Vector3(0, -3, 0), 1 - Math.exp(-dt * 4));
    } else {
      const player = cars[playerIndex];
      cars.forEach((car, i) => {
        const mesh = this.carMeshes[i]; if (!mesh) return;
        mesh.position.set(car.x, 0.45 + (car.offRoad && running ? Math.sin(time * 40) * 0.1 : 0), car.z);
        mesh.rotation.y = car.heading;
        mesh.rotation.z = car.drifting ? Math.sin(time * 8) * 0.035 : 0;
        const flame = mesh.getObjectByName('flame')!;
        flame.visible = car.boosting && running; flame.scale.z = 0.7 + Math.sin(time * 60) * 0.3;
        if (running && (car.offRoad || car.drifting || car.boosting) && Math.abs(car.speed) > 8 && time - this.lastParticle > 0.025) {
          this.emitParticle(car); if (car.isPlayer) this.lastParticle = time;
        }
      });
      const zoom = player.boosting ? 1.12 : 1;
      const portraitZoom = Math.max(1, 0.9 / this.camera.aspect);
      if (this.overview) {
        this.cameraPosition.set(220 * portraitZoom, 310 * portraitZoom, 320 * portraitZoom);
        this.target.lerp(new THREE.Vector3(0, 0, 0), 1 - Math.exp(-dt * 4));
      } else {
        this.cameraPosition.set(player.x + player.vx * 0.35, 82 * zoom * portraitZoom, player.z + 68 * zoom * portraitZoom + player.vz * 0.3);
        this.target.lerp(new THREE.Vector3(player.x + player.vx * 0.25, 0, player.z + player.vz * 0.25), 1 - Math.exp(-dt * 7));
      }
      this.camera.position.lerp(this.cameraPosition, 1 - Math.exp(-dt * 4));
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
      this.secondCamera.position.lerp(new THREE.Vector3(second.x + second.vx * 0.35, 82 * zoom, second.z + 68 * zoom + second.vz * 0.3), 1 - Math.exp(-dt * 4));
      this.secondTarget.lerp(new THREE.Vector3(second.x + second.vx * 0.25, 0, second.z + second.vz * 0.25), 1 - Math.exp(-dt * 7));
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
    p.maxLife = p.life = 0.5 + Math.random() * 0.6;
    p.mesh.position.set(car.x - Math.sin(car.heading) * 2.8, 0.8, car.z - Math.cos(car.heading) * 2.8);
    p.vx = (Math.random() - 0.5) * 4; p.vz = (Math.random() - 0.5) * 4;
    p.mesh.scale.setScalar(0.4 + Math.random() * 0.4); p.mesh.visible = true;
    (p.mesh.material as THREE.MeshBasicMaterial).color.set(car.boosting ? 0x9ce8c4 : this.track.definition.terrain);
  }
}
