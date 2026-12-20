import * as THREE from 'three';
import type { Surface } from './config';

const textures = new Map<string,THREE.CanvasTexture>();

// Small seamless diffuse tiles, with mipmaps so the grit doesn't shimmer in motion.
export function surfaceTexture(surface: Surface | 'ground' | 'water') {
  const existing = textures.get(surface); if (existing) return existing;
  const size = 128, canvas = document.createElement('canvas'); canvas.width=canvas.height=size;
  const ctx = canvas.getContext('2d')!, image=ctx.createImageData(size,size);
  let seed = 431;
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const grain=(seed/4294967296-0.5), phase=x*Math.PI*2/size, along=y*Math.PI*2/size;
    let light=225+grain*32;
    if(surface==='wood') light=221+grain*13+14*Math.sin(phase*4+1.5*Math.sin(along))- (y%16<2?33:0);
    if(surface==='dirt' || surface==='snow' || surface==='cinder') {
      const rut=Math.cos(phase*2+0.13*Math.sin(along)); light-=Math.max(0,rut)*16;
    }
    if(surface==='water') light=217 + 11*Math.sin(along*5+Math.sin(phase*2)) + 7*Math.sin(phase+along*9);
    if(surface==='ground') light=217+grain*24+13*Math.sin(phase*2+Math.cos(along*3))*Math.sin(along);
    const i=(x+y*size)*4; image.data[i]=image.data[i+1]=image.data[i+2]=light; image.data[i+3]=255;
  }
  ctx.putImageData(image,0,0);
  const texture=new THREE.CanvasTexture(canvas); texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.colorSpace=THREE.SRGBColorSpace; texture.anisotropy=4; textures.set(surface,texture); return texture;
}
