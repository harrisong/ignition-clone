import * as THREE from 'three';
import type { Surface } from './config';

const textures = new Map<string,THREE.CanvasTexture>();
type Photo = 'meadow'|'forest'|'cliff'|'sandstone'|'soil'|'snow'|'asphalt'|'timber'|'masonry'|'basalt';
const photos = new Map<Photo,THREE.Texture>();
const roadPhotos: Record<Surface,Photo> = { tarmac:'asphalt', dirt:'soil', cinder:'basalt', wood:'timber', snow:'snow' };

export function photoTexture(name: Photo) {
  if (!photos.has(name)) {
    const texture = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/${name}.webp`);
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
    texture.colorSpace=THREE.SRGBColorSpace; texture.anisotropy=4; photos.set(name,texture);
  }
  return photos.get(name)!;
}

// Small seamless diffuse tiles, with mipmaps so the grit doesn't shimmer in motion.
export function surfaceTexture(surface: Surface | 'water') {
  if (surface !== 'water') return photoTexture(roadPhotos[surface]);
  const existing = textures.get(surface); if (existing) return existing;
  const size = 128, canvas = document.createElement('canvas'); canvas.width=canvas.height=size;
  const ctx = canvas.getContext('2d')!, image=ctx.createImageData(size,size);
  let seed = 431;
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    const grain=(seed/4294967296-0.5), phase=x*Math.PI*2/size, along=y*Math.PI*2/size;
    const wave=Math.sin(along*4+1.8*Math.cos(phase*2)) + 0.75*Math.sin(phase*3+along*3+0.8*Math.cos(along));
    const light=177 + 29*wave + 32*Math.max(0,wave-0.9) + grain*6;
    const i=(x+y*size)*4; image.data[i]=image.data[i+1]=image.data[i+2]=light; image.data[i+3]=255;
  }
  ctx.putImageData(image,0,0);
  const texture=new THREE.CanvasTexture(canvas); texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.colorSpace=THREE.SRGBColorSpace; texture.anisotropy=4; textures.set(surface,texture); return texture;
}
