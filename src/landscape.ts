import * as THREE from 'three';
import { ROAD_WIDTH, type TrackId } from './config';
import type { Track } from './track';
import { surfaceTexture } from './surface-texture';

// Landforms in course coordinates. Negative elevations cut channels below the waterline.
function relief(id: TrackId, x: number, z: number) {
  const hill = (cx: number, cz: number, rx: number, rz: number) => Math.exp(-(((x-cx)/rx)**2 + ((z-cz)/rz)**2));
  const ripple = Math.sin(x * 0.057 + z * 0.021) * Math.cos(z * 0.041) * 2;
  switch (id) {
    case 'falls': return 7 + ripple + 31*hill(-88,-71,75,55) - 36*Math.exp(-((z - 15 - 36*Math.sin(x/76))**2)/280);
    case 'canyon': return 3 + ripple + 42*hill(16,-95,80,63) + 28*hill(-132,-105,50,44) - 24*hill(-60,-28,102,16);
    case 'island': return -16 + 27*hill(-104,146,118,63) + 37*hill(109,-160,93,72) + 21*hill(-153,9,53,59) + ripple;
    case 'ruins': return 5 + ripple + 25*hill(70,-175,86,42) - 32*Math.exp(-((x - 32*Math.sin(z/52))**2)/630);
    case 'alpine': return 4 + ripple + 72*hill(-15,-67,75,65) + 55*hill(-89,64,58,68) + 35*hill(104,55,84,92) - 18*hill(-115,-44,31,64);
    case 'cape': return 2 + ripple + 48*hill(94,-83,52,49) + 28*hill(-118,-110,61,75) - 25*hill(196,119,88,54);
    case 'harbor': return 1 - 24*hill(-247,6,42,109) - 23*hill(232,84,56,57);
  }
}

export function makeLandscape(track: Track) {
  const def = track.definition, cell = 8;
  const nx = Math.ceil((track.extentX + 52) / cell) * 2 + 1;
  const nz = Math.ceil((track.extentZ + 52) / cell) * 2 + 1;
  const ox = (nx-1)*cell/2, oz = (nz-1)*cell/2;
  const heights = new Float32Array(nx*nz);
  for (let j=0; j<nz; j++) for (let i=0; i<nx; i++) {
    const x = i*cell-ox, z = j*cell-oz;
    const rim = Math.max(0, 3 - Math.min(i,j,nx-1-i,nz-1-j));
    heights[j*nx+i] = relief(def.id,x,z) - rim*7;
    const p=track.crossing, dx=x-p.x, dz=z-p.z;
    if (Math.abs(dx*p.tx+dz*p.tz)<15 && Math.abs(-dx*p.tz+dz*p.tx)<74) heights[j*nx+i]=Math.min(heights[j*nx+i],p.y-0.8);
  }
  // Cut a road bench into the hills. At an overpass the lower road cuts the ground;
  // the upper one stays a bridge. Sampling both roads avoids earth through the deck.
  const paths = [{ samples: track.samples, width: ROAD_WIDTH }, ...track.branches];
  for (const path of paths) for (let n=0; n<path.samples.length; n+=3) {
    const p = path.samples[n], col = Math.round((p.x+ox)/cell), row = Math.round((p.z+oz)/cell);
    for (let j=row-5; j<=row+5; j++) for (let i=col-5; i<=col+5; i++) {
      const distance = Math.hypot(i*cell-ox-p.x,j*cell-oz-p.z);
      const rise = Math.max(0,distance-path.width/2-cell*1.6);
      const k = j*nx+i;
      heights[k] = Math.min(heights[k],p.y-0.65 + rise*0.95);
    }
  }
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [], uv: number[] = [];
  const grass = new THREE.Color(def.id === 'island' ? 0x809b46 : def.terrain), rock = new THREE.Color(def.rock);
  const snow = new THREE.Color(0xe2e7e1), sand = new THREE.Color(def.id === 'island' ? 0xdac687 : 0x90846a);
  for (let j=0; j<nz; j++) for (let i=0; i<nx; i++) {
    const k = j*nx+i, h = heights[k], x=i*cell-ox, z=j*cell-oz;
    const shade = grass.clone().lerp(rock,THREE.MathUtils.clamp((h-5)/34,0,0.9));
    if (def.id === 'alpine' || def.id === 'cape') shade.lerp(snow,THREE.MathUtils.clamp((h-18)/18,0,1));
    if (h < -1.5) shade.lerp(sand,0.75);
    shade.multiplyScalar(0.94 + 0.06*Math.sin(x*0.12+Math.cos(z*0.18)));
    vertices.push(x,h,z); colors.push(shade.r,shade.g,shade.b); uv.push(x/19,z/19);
    if (i<nx-1 && j<nz-1) indices.push(k,k+nx,k+1,k+1,k+nx,k+nx+1);
  }
  const geometry = new THREE.BufferGeometry(); geometry.setIndex(indices);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3)); geometry.computeVertexNormals();
  const ground = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({ vertexColors:true, flatShading:true,map:surfaceTexture('ground') })); ground.receiveShadow=true;
  const waterMap=surfaceTexture('water'); waterMap.repeat.set(30,30);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(ox*2,oz*2),new THREE.MeshBasicMaterial({color:def.id === 'island' ? 0x39a6ad : 0x5198a9,map:waterMap}));
  water.rotation.x=-Math.PI/2; water.position.y=-5;
  const heightAt = (x:number,z:number) => {
    const u=THREE.MathUtils.clamp((x+ox)/cell,0,nx-1.001), v=THREE.MathUtils.clamp((z+oz)/cell,0,nz-1.001);
    const k=Math.floor(v)*nx+Math.floor(u), a=u%1, b=v%1;
    return a+b<=1 ? heights[k]*(1-a-b)+heights[k+1]*a+heights[k+nx]*b : heights[k+nx+1]*(a+b-1)+heights[k+1]*(1-b)+heights[k+nx]*(1-a);
  };
  return {ground, water, heightAt};
}
