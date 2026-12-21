import * as THREE from 'three';
import { ROAD_WIDTH, type TrackId } from './config';
import type { Track } from './track';
import { photoTexture, surfaceTexture } from './surface-texture';

// Landforms in course coordinates. Negative elevations cut channels below the waterline.
function relief(id: TrackId, x: number, z: number) {
  const hill = (cx: number, cz: number, rx: number, rz: number) => Math.exp(-(((x-cx)/rx)**2 + ((z-cz)/rz)**2));
  const ripple = Math.sin(x * 0.057 + z * 0.021) * Math.cos(z * 0.041) * 3.5 + 1.2*Math.sin(z*0.162+x*0.089);
  switch (id) {
    case 'falls': return 8 + ripple + 44*hill(-88,-71,75,55) + 21*hill(-180,84,75,66) - 46*Math.exp(-((z - 15 - 36*Math.sin(x/76))**2)/360);
    case 'canyon': return 5 + ripple + 65*hill(16,-95,80,63) + 46*hill(-132,-105,50,44) + 28*hill(176,6,57,115) - 30*hill(-60,-28,102,16);
    case 'island': return -16 + 27*hill(-104,146,118,63) + 37*hill(109,-160,93,72) + 21*hill(-153,9,53,59) + ripple;
    case 'ruins': return 10 + ripple + 44*hill(70,-175,86,42) + 26*hill(-95,-88,64,60) - 40*Math.exp(-((x - 32*Math.sin(z/52))**2)/630);
    case 'alpine': return 4 + ripple + 72*hill(-15,-67,75,65) + 55*hill(-89,64,58,68) + 35*hill(104,55,84,92) - 18*hill(-115,-44,31,64);
    case 'cape': return 2 + ripple + 48*hill(94,-83,52,49) + 28*hill(-118,-110,61,75) - 25*hill(196,119,88,54);
    case 'harbor': return 1 - 24*hill(-247,6,42,109) - 23*hill(232,84,56,57);
    case 'hongkong': return z < -145 ? 4 - Math.min(24,(-145-z)*1.6) : 3 + ripple + 49*hill(119,162,91,70);
  }
}

export function makeTerrain(track: Track) {
  const def = track.definition, cell = 3.5;
  const nx = Math.ceil((track.extentX + 52) / cell) * 2 + 1;
  const nz = Math.ceil((track.extentZ + 52) / cell) * 2 + 1;
  const ox = (nx-1)*cell/2, oz = (nz-1)*cell/2;
  const heights = new Float32Array(nx*nz);
  const distanceToRoute = new Float32Array(nx*nz).fill(Infinity);
  const routeHeight = new Float32Array(nx*nz);
  const ceiling = new Float32Array(nx*nz).fill(Infinity);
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
    const reach=Math.ceil((path.width/2+53)/cell);
    for (let j=Math.max(0,row-reach); j<=Math.min(nz-1,row+reach); j++) for (let i=Math.max(0,col-reach); i<=Math.min(nx-1,col+reach); i++) {
      const distance = Math.hypot(i*cell-ox-p.x,j*cell-oz-p.z);
      const rise = Math.max(0,distance-path.width/2-cell*1.5);
      const k = j*nx+i;
      ceiling[k]=Math.min(ceiling[k],p.y-0.65+rise*1.8);
      if(distance<distanceToRoute[k]) {distanceToRoute[k]=distance;routeHeight[k]=p.y;}
    }
  }
  for(let k=0;k<heights.length;k++) {
    const blend=THREE.MathUtils.clamp((60-distanceToRoute[k])/32,0,1);
    const dryBank=THREE.MathUtils.smoothstep(heights[k],-4,5);
    heights[k]=Math.min(ceiling[k],heights[k]+routeHeight[k]*blend*dryBank);
  }
  const heightAt = (x:number,z:number) => {
    const u=THREE.MathUtils.clamp((x+ox)/cell,0,nx-1.001), v=THREE.MathUtils.clamp((z+oz)/cell,0,nz-1.001);
    const k=Math.floor(v)*nx+Math.floor(u), a=u%1, b=v%1;
    return a+b<=1 ? heights[k]*(1-a-b)+heights[k+1]*a+heights[k+nx]*b : heights[k+nx+1]*(a+b-1)+heights[k+1]*(1-b)+heights[k+nx]*(1-a);
  };
  return {nx,nz,ox,oz,cell,heights,heightAt};
}

export function makeLandscape(track: Track) {
  const def=track.definition, {nx,nz,ox,oz,cell,heights,heightAt}=track.terrain;
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [], uv: number[] = [];
  const baseColors: Record<TrackId,number> = {falls:0x91bb6e, ruins:0x82aa63, alpine:0xf6f6ef, canyon:0xf0bc84, cape:0xa6a88a, island:0x9fbb76, harbor:0x777481,hongkong:0x8a9d83};
  const grass = new THREE.Color(baseColors[def.id]), rock = new THREE.Color(def.id==='canyon'?0xdca780:0xb6b0a2);
  const snow = new THREE.Color(0xe2e7e1), sand = new THREE.Color(def.id === 'island' ? 0xdac687 : 0x90846a);
  for (let j=0; j<nz; j++) for (let i=0; i<nx; i++) {
    const k = j*nx+i, h = heights[k], x=i*cell-ox, z=j*cell-oz;
    const shade = grass.clone().lerp(rock,THREE.MathUtils.clamp((h-5)/34,0,0.9));
    if (def.id === 'alpine' || def.id === 'cape') shade.lerp(snow,THREE.MathUtils.clamp((h-18)/18,0,1));
    if (h < -1.5) shade.lerp(sand,0.75);
    const field=def.id==='falls' && x>126 && z>-118 && z<20;
    shade.multiplyScalar(field ? 0.79+0.21*Math.tanh(Math.sin(x*0.27+z*0.07)*4) : 0.92+0.08*Math.sin(x*0.12+Math.cos(z*0.18)));
    vertices.push(x,h,z); colors.push(shade.r,shade.g,shade.b); uv.push(x/19,z/19);
    if (i<nx-1 && j<nz-1) indices.push(k,k+nx,k+1,k+1,k+nx,k+nx+1);
  }
  const geometry = new THREE.BufferGeometry(); geometry.setIndex(indices);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3)); geometry.computeVertexNormals();
  const floorMap = photoTexture(def.id==='canyon'?'soil':def.id==='alpine'?'snow':def.id==='harbor'?'asphalt':def.id==='ruins'?'forest':'meadow');
  const cliffMap = photoTexture(def.id==='canyon'?'sandstone':def.id==='cape'?'basalt':'cliff');
  const finish = new THREE.MeshStandardMaterial({ vertexColors:true, map:floorMap });
  // Project the cliff photograph onto the banks, rather than stretching a
  // top-down grass tile up a near-vertical wall. Level areas retain the floor map.
  finish.onBeforeCompile = shader => {
    shader.uniforms.cliffMap={value:cliffMap};
    shader.vertexShader='varying vec3 terrainPos; varying vec3 terrainNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nterrainPos=position; terrainNormal=normal;');
    shader.fragmentShader='uniform sampler2D cliffMap; varying vec3 terrainPos; varying vec3 terrainNormal;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 n=abs(normalize(terrainNormal));
      vec3 cliffX=texture2D(cliffMap,terrainPos.zy/13.0).rgb;
      vec3 cliffZ=texture2D(cliffMap,terrainPos.xy/13.0).rgb;
      vec3 cliff=mix(cliffZ,cliffX,n.x/(n.x+n.z+0.001));
      vec2 warp=0.07*vec2(sin(terrainPos.x*0.027+terrainPos.z*0.012),cos(terrainPos.z*0.032));
      vec3 groundA=texture2D(map,vMapUv+warp).rgb;
      vec3 groundB=texture2D(map,vec2(-vMapUv.y,vMapUv.x)*0.57-warp).rgb;
      float groundMix=0.4+0.24*sin(terrainPos.x*0.053+terrainPos.z*0.037);
      diffuseColor.rgb *= mix(mix(groundA,groundB,groundMix),cliff,smoothstep(0.13,0.47,1.0-n.y));`);
  };
  const ground = new THREE.Mesh(geometry,finish); ground.receiveShadow=true;
  const waterPoints:number[]=[], waterUv:number[]=[], waterColors:number[]=[], waterIndex:number[]=[];
  const shore=new THREE.Color(0xcae9dc), shelf=new THREE.Color(def.id==='island'?0x45bed0:0x598f88), deep=new THREE.Color(def.id==='island'?0x0c5874:0x28515b);
  for(let k=0;k<heights.length;k++) {
    const x=(k%nx)*cell-ox,z=Math.floor(k/nx)*cell-oz,depth=-5-heights[k];
    const tint=shelf.clone().lerp(deep,THREE.MathUtils.clamp(depth/9,0,1)).lerp(shore,THREE.MathUtils.clamp(1-depth/2,0,1));
    waterPoints.push(x,-5,z);waterColors.push(tint.r,tint.g,tint.b);waterUv.push(x/23,z/19);
    if(k%nx<nx-1 && k+nx+1<heights.length && Math.min(heights[k],heights[k+1],heights[k+nx],heights[k+nx+1])<-5)
      waterIndex.push(k,k+nx,k+1,k+1,k+nx,k+nx+1);
  }
  const waterGeometry=new THREE.BufferGeometry();waterGeometry.setIndex(waterIndex);
  waterGeometry.setAttribute('position',new THREE.Float32BufferAttribute(waterPoints,3)); waterGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(waterUv,2));
  waterGeometry.setAttribute('color',new THREE.Float32BufferAttribute(waterColors,3));
  const water=new THREE.Mesh(waterGeometry,new THREE.MeshBasicMaterial({vertexColors:true,map:surfaceTexture('water')}));
  return {ground, water, heightAt};
}
