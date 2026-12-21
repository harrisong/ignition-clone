import * as THREE from 'three';

function meshGeometry(points: number[], triangles: number[], uv: number[]) {
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); g.setIndex(triangles); g.computeVertexNormals(); return g;
}

// Rings share an irregular outline, so strata line up down the face of an outcrop.
export function outcrop(radius: number, height: number, seed: number) {
  const vertices:number[]=[], uv:number[]=[], indices:number[]=[];
  const sides=18, radii=[1,1.04,0.92,0.96,0.76,0.67,0.15], levels=[0,0.14,0.34,0.49,0.76,0.95,1.04];
  for(let tier=0;tier<radii.length;tier++) for(let i=0;i<=sides;i++) {
    const a=i*2*Math.PI/sides, relief=0.9+0.12*Math.sin(3*a+seed)+0.09*Math.cos(5*a-seed);
    const r=radius*radii[tier]*relief, h=height*levels[tier]*(1+0.06*Math.sin(a*2+seed));
    vertices.push(Math.sin(a)*r+0.14*h,h,Math.cos(a)*r*0.85); uv.push(i/sides*2.5,h/8);
    if(tier>0 && i<sides) {
      const v=tier*(sides+1)+i,b=v-sides-1; indices.push(b,b+1,v,v,b+1,v+1);
    }
  }
  const top=(radii.length-1)*(sides+1);
  for(let i=1;i<sides-1;i++) indices.push(top,top+i,top+i+1);
  return meshGeometry(vertices,indices,uv);
}

export function pineBoughs(radius:number, seed:number) {
  const p:number[]=[],uv:number[]=[],tri:number[]=[];
  // Individual drooping sprays fan out around the trunk, overlapping the tier below.
  for(let tier=0;tier<5;tier++) for(let limb=0;limb<9;limb++) {
    const a=limb*2*Math.PI/9+tier*1.69+seed, r=radius*(1-tier*0.16)*(0.9+0.12*Math.cos(limb*7+seed));
    const h=2.6+tier*1.5, first=p.length/3;
    for(const [rad,angle,y] of [[0.04,a,h+2.9],[r*0.54,a-0.38,h+0.5],[r*0.62,a,h+0.92],[r*0.58,a+0.38,h+0.46],[r,a,h-0.67]]) {
      p.push(Math.sin(angle)*rad,y,Math.cos(angle)*rad);uv.push(rad/r,y/6);
    }
    for(const i of [0,1,2,0,2,3,1,4,2,2,4,3])tri.push(first+i);
  }
  return meshGeometry(p,tri,uv);
}

export function palmCrown(seed:number) {
  const p:number[]=[],uv:number[]=[],tri:number[]=[];
  for(let leaf=0;leaf<11;leaf++) {
    const a=leaf*2.39996+seed, length=4.5+1.3*Math.cos(a*3), dx=Math.sin(a),dz=Math.cos(a);
    const center=(t:number)=>[dx*t*length,9.4+Math.sin(t*Math.PI)*1.5-t*t*2.4,dz*t*length];
    for(let j=0;j<9;j++) {
      const t=j/9,n=(j+1)/9,width=0.65*Math.sin((t+0.1)*Math.PI/1.12),base=p.length/3;
      const root=center(t),tip=center(n),edge=center(Math.min(1,n+0.06));
      p.push(...root,...tip,edge[0]-dz*width,edge[1]-0.4,edge[2]+dx*width,edge[0]+dz*width,edge[1]-0.4,edge[2]-dx*width);
      uv.push(0.5,t,0.5,n,0,n,1,n);tri.push(base,base+2,base+1,base,base+1,base+3);
    }
  }
  return meshGeometry(p,tri,uv);
}
