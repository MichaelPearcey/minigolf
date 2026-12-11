import {rampSurface,surfaceAt} from './layouts.js?v=6';

// Rings are immutable course geometry. Store their fixed broad-phase bounds
// outside the hole, so network snapshots and deterministic course data stay plain.
const rings=new WeakMap();
function geometry(ring) {
  let data=rings.get(ring);
  if(data)return data;
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity,area=0;
  for(let i=0;i<ring.length;i++){
    const [x,z]=ring[i],[u,v]=ring[(i+1)%ring.length];
    minX=Math.min(minX,x);maxX=Math.max(maxX,x);
    minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);
    area+=x*v-u*z;
  }
  data={minX,maxX,minZ,maxZ,winding:Math.sign(area)||1};
  rings.set(ring,data);
  return data;
}

// Nearest point on a possibly concave footprint. nx,nz point out of its solid,
// so an inside point and an outside point have consistent sidewall normals.
export function ringContact(ring,x,z){
  let inside=false,best=Infinity,qx=0,qz=0,ex=0,ez=0;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const a=ring[j],b=ring[i],dx=b[0]-a[0],dz=b[1]-a[1];
    if((a[1]>z)!==(b[1]>z) && x<a[0]+(z-a[1])*dx/dz)inside=!inside;
    const length2=dx*dx+dz*dz;
    if(!length2)continue;
    const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/length2));
    const u=a[0]+dx*t,v=a[1]+dz*t,d2=(x-u)**2+(z-v)**2;
    if(d2<best){best=d2;qx=u;qz=v;ex=dx;ez=dz;}
  }
  const dist=Math.sqrt(best);
  if(dist>1e-10){
    const k=(inside?-1:1)/dist;
    return {inside,qx,qz,dist,nx:(x-qx)*k,nz:(z-qz)*k};
  }
  const n=geometry(ring).winding/(Math.hypot(ex,ez)||1);
  return {inside:true,qx,qz,dist,nx:ez*n,nz:-ex*n};
}

export function platformFootprint(p,x,z,margin=0){
  const b=geometry(p.ring);
  if(x<b.minX-margin || x>b.maxX+margin || z<b.minZ-margin || z>b.maxZ+margin)return null;
  const edge=ringContact(p.ring,x,z);
  return edge.inside || edge.dist<=margin ? edge : null;
}

// Elevated ramps are mounted to a deck by their absolute base height. Their
// profiles are measured from that deck, just as ground ramps rise from turf.
export function platformSurface(p,h,x,z){
  let height=p.top,dx=0,dz=0;
  for(const r of h.ramps||[]){
    if(!(r.base>0) || Math.abs(r.base-p.top)>1e-6)continue;
    if(r.sourcePlatform!=null && h.platforms?.[r.sourcePlatform]!==p)continue;
    const rise=rampSurface(r,x,z);
    height+=rise.height;dx+=rise.dx;dz+=rise.dz;
  }
  return {height,dx,dz};
}

export function platformAt(h,x,z){
  let highest=null;
  for(const p of h.platforms||[]){
    if((!highest||p.top>highest.top)&&platformFootprint(p,x,z))highest=p;
  }
  return highest;
}

export function playableSurface(h,x,z) {
  let ground=surfaceAt(h,x,z);
  for(const p of h.platforms||[]){
    if(!platformFootprint(p,x,z))continue;
    const top=platformSurface(p,h,x,z);
    if(top.height>=ground.height)ground=top;
  }
  return ground;
}

export function cupHeight(h){
  return h.cupHeight ?? playableSurface(h,...h.cup).height;
}
