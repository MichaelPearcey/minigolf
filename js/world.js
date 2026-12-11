import * as T from '../vendor/three.module.js';
import {palm, planting, rocks, beachSet, cloud} from './scenery.js';
import {RADIUS, CUP_RADIUS, LIP_RADIUS, CUP_DEPTH} from './course.js?v=6';
import {surfaceAt} from './layouts.js?v=6';
import {buildAdventureArt} from './adventure-art.js?v=6';
import {cupHeight,platformAt,platformSurface,playableSurface} from './platforms.js?v=6';
import {addPlatformTrim} from './platform-art.js?v=6';
import {buildExpeditionArt} from './expedition-art.js?v=6';
import {buildLandmarks} from './landmarks.js?v=6';
import {jumpGapAt,poolOutline,POOL_DEPTH,channelAt,deckRings} from './hazards.js?v=6';

const TAU=Math.PI*2, V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const mat=(color,opts={})=>new T.MeshStandardMaterial({color,roughness:.8,...opts});
const mesh=(geo,material)=>new T.Mesh(geo,material);
function put(parent,obj,x,y,z) { obj.position.set(x,y,z); parent.add(obj); return obj; }
function rng(seed) { return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296); }
function tex(canvas) {const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t;}
function painted(w,h,draw) {
  const c=document.createElement('canvas'); c.width=w;c.height=h;
  draw(c.getContext('2d'),w,h); return tex(c);
}
function ballTexture() {
  return painted(512,256,(c,w,h)=>{
    c.fillStyle='#fff'; c.fillRect(0,0,w,h);
    for(let j=0;j<19;j++) for(let i=-1;i<36;i++){
      const x=(i+(j%2)*.5)*w/35,y=j*h/18;
      const g=c.createRadialGradient(x-1,y-1,.5,x,y,5.6);
      g.addColorStop(0,'#c7cdd0');g.addColorStop(.65,'#e5e8e5');g.addColorStop(.86,'#fff');g.addColorStop(1,'#f1f6f2');
      c.fillStyle=g;c.beginPath();c.ellipse(x,y,5.7,5,0,0,TAU);c.fill();
    }
  });
}
function turf() {
  const t=painted(512,512,(c,w,h)=>{
    const r=rng(71), d=c.createImageData(w,h);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      const i=(y*w+x)*4, stripe=y<h/2 ? 1:.915;
      const speck=(r()-.5)*19+Math.sin(x*.8+y*.5)*1.5;
      d.data[i]=99*stripe+speck;d.data[i+1]=186*stripe+speck;d.data[i+2]=69*stripe+speck*.8;d.data[i+3]=255;
    }c.putImageData(d,0,0);
  });
  t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(.33,.33);return t;
}
function sandTexture(){
  const t=painted(256,256,(c,w,h)=>{
    c.fillStyle='#ffdfa0';c.fillRect(0,0,w,h);const r=rng(21);
    for(let i=0;i<18000;i++){c.fillStyle=i%2?'rgba(180,116,69,.14)':'rgba(255,255,239,.52)';c.fillRect(r()*w,r()*h,r()*1.8+.4,r()*1.4+.3);}
  });t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(.64,.64);return t;
}
const sandMat=mat('white',{map:sandTexture()}), grass=mat('white',{map:turf()}),
  cream=mat('#ffedc8'), railPink=mat('#ed8d6f'), wood=mat('#9f643d'),
  deep=mat('#214a39'), white=mat('#fff8dc'), coral=mat('#ff654f');
const contours={value:0};
grass.onBeforeCompile=shader=>{
  shader.uniforms.contours=contours;
  shader.vertexShader='varying float turfHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nturfHeight=position.y;');
  shader.fragmentShader='varying float turfHeight; uniform float contours;\n'+shader.fragmentShader.replace('#include <map_fragment>',
    `#include <map_fragment>
    float level=turfHeight*4.;
    float change=max(fwidth(level),.0001);
    float edge=abs(fract(level+.5)-.5)/change;
    float line=(1.-smoothstep(.45,1.35,edge))*smoothstep(.12,.22,turfHeight)*smoothstep(.0001,.003,change);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.84,.95,.63),line*contours*.72);`);
};
const liner=mat('#294237',{side:T.DoubleSide}), lip=mat('#d8dda9',{side:T.DoubleSide});
const teeMat=mat('#ecf1a5',{transparent:true,opacity:.76});
const bumperSide=mat('#cf9176'), bumperTop=mat('#f4c5a2'), bumperStripe=mat('#fff1cc');
const poolSide=mat('#427976',{side:T.DoubleSide}),poolRim=mat('#f9d9a6',{side:T.DoubleSide});
const poolWater=new T.ShaderMaterial({uniforms:{t:{value:0}},side:T.DoubleSide,vertexShader:
  'varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`uniform float t;varying vec2 p;void main(){
    float wave=sin(p.x*16.+1.4*sin(p.y*11.+t*.9)+t)+cos(p.y*13.-t*1.15);
    float line=1.-smoothstep(.02,.27,abs(wave));
    gl_FragColor=vec4(mix(vec3(.055,.60,.68),vec3(.47,.91,.86),.58*line),1.);}`});
const up=V(0,1,0), diskNormal=V(0,0,1);
const shoreLevels=[[.02,-.41],[.72,-.43],[.86,-.49],[.94,-.62],[.995,-.96],[1.03,-1.26],[1.095,-1.56],[1.12,-1.72]];
function polar(a) {return 1+.068*Math.sin(3*a+.8)+.048*Math.cos(5*a-.5)+.023*Math.sin(7*a+.3);}
function island(parent,rx,rz,seed=0) {
  const points=[],uv=[],faces=[],N=144;
  for(const [r,y] of shoreLevels) for(let i=0;i<N;i++){
    const a=i/N*TAU, f=polar(a+seed)*r, x=rx*Math.cos(a)*f,z=rz*Math.sin(a)*f;
    points.push(x,y+.018*Math.sin(a*11+seed)*r,z);uv.push(x,z);
  }
  for(let k=0;k<shoreLevels.length-1;k++) for(let i=0;i<N;i++){
    const a=k*N+i,b=k*N+(i+1)%N,c=a+N,d=b+N;faces.push(a,b,c,b,d,c);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(faces);g.computeVertexNormals();
  const m=mesh(g,sandMat);m.receiveShadow=true;parent.add(m);return m;
}
function outward(points,i) {
  const a=points[(i+points.length-1)%points.length], b=points[(i+1)%points.length];
  const x=b[1]-a[1],z=a[0]-b[0],len=Math.hypot(x,z);return [x/len,z/len];
}
function onGreen(ring,x,z){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[j],b=ring[i];
    if((a[1]>z)!==(b[1]>z)&&x<a[0]+(z-a[1])*(b[0]-a[0])/(b[1]-a[1]))inside=!inside;
  }
  return inside;
}
function featureBelow(h,x,z){
  const platform=platformAt(h,x,z),ground=platform?platformSurface(platform,h,x,z):surfaceAt(h,x,z);
  for(const {a,b,r,height} of h.obstacles){
    const dx=b[0]-a[0],dz=b[1]-a[1],q=T.MathUtils.clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1);
    if((x-a[0]-q*dx)**2+(z-a[1]-q*dz)**2<=r*r){
      const cap=surfaceAt(h,x,z).height+height;
      if(cap>ground.height)return {...ground,height:cap,bumper:true,platform};
    }
  }
  return {...ground,platform};
}
function coastEdge(h,a,b){
  return a[1]===b[1] && h.crossings?.some(c=>c.nearZ===a[1] || c.farZ===a[1]);
}
function ribbon(parent,points,profile,materials,h,openCoasts=false) {
  const pos=[],ind=[],g=new T.BufferGeometry(),n=points.length;
  profile.forEach(([r,y])=>points.forEach(([x,z],i)=>{
    const [nx,nz]=outward(points,i);pos.push(x+nx*r,y+surfaceAt(h,x,z).height,z+nz*r);
  }));
  for(let k=0;k<profile.length-1;k++) {
    const start=ind.length;
    for(let i=0;i<n;i++) {
      if(openCoasts && coastEdge(h,points[i],points[(i+1)%n]))continue;
      const a=k*n+i,b=k*n+(i+1)%n,c=a+n,d=b+n;ind.push(a,b,c,b,d,c);
    }
    g.addGroup(start,ind.length-start,profile[k][2]||0);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(ind);g.computeVertexNormals();
  const m=mesh(g,materials);m.receiveShadow=m.castShadow=true;parent.add(m);
}
function playingSurface(h,ring,platform=null) {
  const shape=new T.Shape(ring.map(([x,z])=>new T.Vector2(x,-z)));
  if(platform===platformAt(h,...h.cup)&&onGreen(ring,...h.cup)){
    const cutout=new T.Path();cutout.absarc(h.cup[0],-h.cup[1],CUP_RADIUS+LIP_RADIUS,0,TAU,true);
    shape.holes.push(cutout);
  }
  for(const r of h.ramps||[])if(!platform && r.jumpGap && onGreen(ring,r.x,r.z)){
    shape.holes.push(new T.Path(poolOutline(r).map(([x,z])=>new T.Vector2(x,-z))));
  }
  const base=new T.ShapeGeometry(shape,48), xy=base.attributes.position, indices=base.index.array;
  const xz=[],pos=[],norm=[],uv=[],faces=[],midpoints=new Map();
  function vertex(x,z){
    const {height,dx,dz}=platform?platformSurface(platform,h,x,z):surfaceAt(h,x,z),len=Math.hypot(dx,1,dz);
    xz.push([x,z]);pos.push(x,height,z);norm.push(-dx/len,1/len,-dz/len);uv.push(x,-z);
    return xz.length-1;
  }
  for(let i=0;i<xy.count;i++)vertex(xy.getX(i),-xy.getY(i));
  const distanceSq=(a,b)=>(xz[a][0]-xz[b][0])**2+(xz[a][1]-xz[b][1])**2;
  const ramps=(h.ramps||[]).filter(r=>platform?r.base>0&&Math.abs(r.base-platform.top)<.02:!r.base);
  const rampBounds=ramps.map(r=>{
    const endX=r.x+Math.sin(r.angle)*(r.length+1),endZ=r.z-Math.cos(r.angle)*(r.length+1);
    const margin=r.width/2+.7;
    return [Math.min(r.x,endX)-margin,Math.max(r.x,endX)+margin,Math.min(r.z,endZ)-margin,Math.max(r.z,endZ)+margin];
  });
  function triangle(a,b,c){
    const ab=distanceSq(a,b),bc=distanceSq(b,c),ca=distanceSq(c,a);
    const nearRamp=rampBounds.some(([x0,x1,z0,z1])=>
      Math.min(xz[a][0],xz[b][0],xz[c][0])<x1 && Math.max(xz[a][0],xz[b][0],xz[c][0])>x0 &&
      Math.min(xz[a][1],xz[b][1],xz[c][1])<z1 && Math.max(xz[a][1],xz[b][1],xz[c][1])>z0);
    const resolution=nearRamp ? .18 : .52;
    if(Math.max(ab,bc,ca)<=resolution**2){faces.push(a,b,c);return;}
    // Refine the longest edge; neighbouring faces share midpoint vertices.
    if(bc>ab && bc>=ca)[a,b,c]=[b,c,a];
    else if(ca>ab)[a,b,c]=[c,a,b];
    const key=Math.min(a,b)*16777216+Math.max(a,b);
    let m=midpoints.get(key);
    if(m===undefined){m=vertex((xz[a][0]+xz[b][0])/2,(xz[a][1]+xz[b][1])/2);midpoints.set(key,m);}
    triangle(a,m,c);triangle(m,b,c);
  }
  for(let i=0;i<indices.length;i+=3){
    if((!platform&&h.terrain?.length)||ramps.length)triangle(indices[i],indices[i+1],indices[i+2]);
    else faces.push(indices[i],indices[i+1],indices[i+2]);
  }
  base.dispose();
  const g=new T.BufferGeometry();g.setIndex(faces);g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  return g;
}
function obstacle(parent,h,{a,b,r,height}){
  const dx=b[0]-a[0],dz=b[1]-a[1],angle=Math.atan2(dz,dx);
  const ring=[];
  // Both straight sections and the semicircular end caps use the collider's exact outline.
  const straight=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.25));
  for(let side=0;side<2;side++){
    const end=side?a:b,other=side?b:a,start=angle+Math.PI*(side-.5);
    for(let j=0;j<=32;j++){const t=start+Math.PI*j/32;ring.push([end[0]+r*Math.cos(t),end[1]+r*Math.sin(t)]);}
    const ux=r*Math.cos(start+Math.PI),uz=r*Math.sin(start+Math.PI);
    for(let j=1;j<straight;j++)ring.push([T.MathUtils.lerp(end[0],other[0],j/straight)+ux,T.MathUtils.lerp(end[1],other[1],j/straight)+uz]);
  }
  const bevel=Math.min(.04,r*.18,height*.18), cx=(a[0]+b[0])/2,cz=(a[1]+b[1])/2;
  const pos=[],ind=[],geo=new T.BufferGeometry(),n=ring.length;
  const bands=[[0,0],[0,height*.32],[0,height*.45],[0,height-bevel],[bevel,height]];
  for(const [inset,y] of bands)ring.forEach(([x,z],i)=>{
    const [nx,nz]=outward(ring,i);x-=nx*inset;z-=nz*inset;pos.push(x,surfaceAt(h,x,z).height+y,z);
  });
  for(let k=0;k<bands.length-1;k++){
    for(let i=0;i<n;i++){const a=k*n+i,b=k*n+(i+1)%n;ind.push(a,a+n,b,b,a+n,b+n);}
    geo.addGroup(k*n*6,n*6,k===1?1:k===3?2:0);
  }
  let top=(bands.length-1)*n;const start=ind.length;
  const inner=Math.max(1,Math.ceil((Math.hypot(dx,dz)/2+r)/.23));
  for(let j=1;j<inner;j++){
    const next=pos.length/3;
    for(let i=0;i<n;i++){
      const k=((bands.length-1)*n+i)*3;
      const x=T.MathUtils.lerp(pos[k],cx,j/inner),z=T.MathUtils.lerp(pos[k+2],cz,j/inner);
      pos.push(x,surfaceAt(h,x,z).height+height,z);
    }
    for(let i=0;i<n;i++){const k=(i+1)%n;ind.push(top+i,next+i,top+k,top+k,next+i,next+k);}
    top=next;
  }
  const center=pos.length/3;pos.push(cx,surfaceAt(h,cx,cz).height+height,cz);
  for(let i=0;i<n;i++)ind.push(center,top+(i+1)%n,top+i);
  geo.addGroup(start,ind.length-start,2);geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(ind);geo.computeVertexNormals();
  const m=mesh(geo,[bumperSide,bumperStripe,bumperTop]);m.castShadow=m.receiveShadow=true;parent.add(m);
}
const cliffRock=mat('white',{vertexColors:true,side:T.DoubleSide});
const runwayPaint=mat('white',{vertexColors:true,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1});
function jumpMarks(parent,h){
  const positions=[],colors=[],chalk=new T.Color('#fff6c7'),blue=new T.Color('#126f79');
  function stripe(x,z,dx,dz,width,color){
    const n=Math.hypot(dx,dz),sx=-dz*width/(2*n),sz=dx*width/(2*n);
    for(const [end,side] of [[0,-1],[0,1],[1,1],[0,-1],[1,1],[1,-1]]){
      const px=x+end*dx+side*sx,pz=z+end*dz+side*sz;
      positions.push(px,surfaceAt(h,px,pz).height+.012,pz);colors.push(color.r,color.g,color.b);
    }
  }
  for(const c of h.crossings||[]){
    const r=h.ramps[c.rampIndex],w=r.width*.32;
    for(const side of [-1,1]){
      for(let i=0;i<4;i++)stripe(r.x+side*w,c.staging[1]+.45-i*.43,0,-.24,.10,i%2?blue:chalk);
      const [x,z]=c.landing;
      stripe(x+side*(w+.24),z+.28,0,-.62,.12,chalk);
      stripe(x+side*(w+.24),z-.28,-side*.36,0,.12,chalk);
    }
  }
  if(!positions.length)return;
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();parent.add(mesh(g,runwayPaint));
}
function cliffs(parent,h,ring){
  const positions=[],colors=[],indices=[];
  const palette=h.theme==='volcano'?['#333e59','#525274','#dda16e','#65506c']:
    h.theme==='ruins'?['#536953','#94a36b','#edce91','#b99264']:['#565d72','#ac8166','#f7cd91','#c88969'];
  const layers=palette.map(c=>new T.Color(c));
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1];
    const length=Math.hypot(dx,dz),steps=Math.max(1,Math.ceil(length/(coastEdge(h,a,b) ? .14 : .7)));
    for(let j=0;j<=steps;j++){
      const t=j/steps,x=a[0]+dx*t,z=a[1]+dz*t,top=surfaceAt(h,x,z).height,base=-1.64;
      const vein=.032*Math.sin(x*2.4+z*.7),ys=[base,base+(top-base)*.34+vein,top-.25+vein,top-.14+vein,top-.004];
      const index=positions.length/3;
      for(let k=0;k<4;k++){
        const tone=1+.032*Math.sin(x*2.7+z*1.9+k);
        for(const y of [ys[k],ys[k+1]]){
          positions.push(x,y,z);colors.push(layers[k].r*tone,layers[k].g*tone,layers[k].b*tone);
        }
        if(j){const q=index+k*2;indices.push(q-8,q-7,q,q,q-7,q+1);}
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();
  const m=mesh(g,cliffRock);m.castShadow=m.receiveShadow=true;parent.add(m);
}
function course(parent,h){
  for(const ring of deckRings(h)){
    const ground=mesh(playingSurface(h,ring),grass);ground.receiveShadow=true;parent.add(ground);
    ribbon(parent,ring,[[0,-.01,0],[0,.16,1],[.025,.198,1],[.055,.21,1],[.21,.21,1],[.25,.17,0],[.25,-.08,2],[.25,-.12,2],[.25,-.26,0],[.245,-.68,0]], [railPink,cream,white],h,true);
    if(h.crossings?.length)cliffs(parent,h,ring);
  }
  for(const p of h.platforms||[]){
    const green=mesh(playingSurface(h,p.ring,p),grass);
    green.receiveShadow=green.castShadow=true;parent.add(green);
  }
  addPlatformTrim(parent,h);
  const [x,z]=h.cup,y=cupHeight(h);
  const lining=mesh(new T.CylinderGeometry(CUP_RADIUS,CUP_RADIUS,CUP_DEPTH-LIP_RADIUS,96,1,true),liner);
  put(parent,lining,x,y-(CUP_DEPTH+LIP_RADIUS)/2,z);
  const bottom=mesh(new T.CircleGeometry(CUP_RADIUS,96),deep);
  bottom.rotation.x=-Math.PI/2;put(parent,bottom,x,y-CUP_DEPTH,z);
  const profile=[];
  for(let i=0;i<=12;i++){const a=i*Math.PI/24;profile.push(new T.Vector2(CUP_RADIUS+LIP_RADIUS*(1-Math.cos(a)),-LIP_RADIUS*(1-Math.sin(a))));}
  put(parent,mesh(new T.LatheGeometry(profile,96),lip),x,y,z);
  for(let i=-3;i<=3;i++){
    const x=h.tee[0]+i*.27,z=h.tee[1]+.32;
    put(parent,mesh(new T.BoxGeometry(.19,.008,.04),teeMat),x,playableSurface(h,x,z).height+.009,z);
  }
  for(const bumper of h.obstacles)if(!['drum','bollard','totem'].includes(bumper.kind))obstacle(parent,h,bumper);
  jumpMarks(parent,h);
  for(const r of h.ramps||[])if(r.jumpGap){
    const ring=poolOutline(r),verts=[];
    const cx=ring.reduce((sum,p)=>sum+p[0],0)/ring.length,cz=ring.reduce((sum,p)=>sum+p[1],0)/ring.length;
    const y=surfaceAt(h,cx,cz).height-POOL_DEPTH;
    for(let i=0;i<ring.length;i++){
      const [x,z]=ring[i],[nx,nz]=ring[(i+1)%ring.length];
      verts.push(cx,y,cz,x,y,z,nx,y,nz);
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(verts,3));parent.add(mesh(g,poolWater));
    ribbon(parent,ring,[[0,-POOL_DEPTH-.04,0],[0,.006,0],[-.065,.006,1]],[poolSide,poolRim],h);
  }
}
function flag(parent,h,index) {
  const height=2.8;
  const pole=mesh(new T.CylinderGeometry(.032,.042,height,24),white);pole.castShadow=true;put(parent,pole,h.cup[0],height/2-.18,h.cup[1]);
  for(let i=0;i<4;i++)put(parent,mesh(new T.CylinderGeometry(.043,.043,.22,18),deep),h.cup[0],.25+i*.51,h.cup[1]);
  put(parent,mesh(new T.SphereGeometry(.078,24,16),cream),h.cup[0],height-.14,h.cup[1]);
  const image=painted(256,144,(c,w,h)=>{
    c.fillStyle='#ff6652';c.fillRect(0,0,w,h);c.fillStyle='#fff4d8';c.fillRect(9,0,4,h);c.font='bold 77px Arial';c.fillText(String(index+1).padStart(2,'0'),59,101);
  });
  const geo=new T.PlaneGeometry(1.4,.77,24,8);geo.translate(.7,-.385,0);
  const m=mesh(geo,mat('white',{map:image,side:T.DoubleSide}));put(parent,m,h.cup[0],height-.22,h.cup[1]);return m;
}
function beachDetails(g) {
  const props=[];
  const soft=painted(64,64,(c)=>{const grad=c.createRadialGradient(32,32,2,32,32,32);grad.addColorStop(0,'rgba(89,67,43,.3)');grad.addColorStop(1,'rgba(140,88,58,0)');c.fillStyle=grad;c.fillRect(0,0,64,64);});
  const ao=new T.MeshBasicMaterial({map:soft,transparent:true,depthWrite:false});
  function placeProp(obj,side,zFraction,offset,support,shade,angle=0) {
    obj.rotation.y=angle;g.add(obj);
    const shadow=mesh(new T.PlaneGeometry(shade,shade*.78),ao);shadow.rotation.x=-Math.PI/2;g.add(shadow);
    props.push({obj,side,zFraction,offset,support,shadow,extent:new T.Box3().setFromObject(obj),box:new T.Box3()});
  }
  placeProp(palm(4.8,12),-1,-.52,.06,.4,2.25);
  placeProp(palm(3.35,84),-1,-.31,1.15,.36,1.85,1.7);
  placeProp(palm(4.35,73),1,.23,.08,.4,2,.8);
  placeProp(planting(1.7,72),-1,-.55,.32,.72,2.1);
  placeProp(planting(1.45,13),1,.31,.33,.64,1.85);
  placeProp(planting(1.2,28),1,.79,0,.54,1.6);
  placeProp(planting(1.27,12),1,-.54,.2,.55,1.8);
  placeProp(rocks(1.6,53),-1,.49,.65,.78,1.9);
  placeProp(rocks(1.32,9),1,-.67,.23,.7,1.6);
  placeProp(rocks(.86,61),1,.87,.18,.44,1.1);
  placeProp(beachSet(12),-1,-.01,.33,1.25,2.9,-1.75);
  // Tiny coral sea stars on the wet sand.
  const star=new T.Shape();for(let i=0;i<10;i++){const a=i*Math.PI/5,r=i%2?.085:.25;star[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r);}
  star.closePath();const st=new T.ExtrudeGeometry(star,{depth:.035,bevelThickness:.02,bevelSize:.022,bevelSegments:3});
  st.rotateX(-Math.PI/2);placeProp(mesh(st,coral),1,.74,.86,.2,.5);placeProp(mesh(st,coral),-1,.36,2,.2,.5);placeProp(mesh(st,coral),-1,.96,.6,.2,.5);
  return props;
}
// The swept horizontal box of each decoration stays beyond the green and its rail.
// Tall foliage can frame a dogleg without hiding a ball underneath it.
function sideAt(boundary,lowZ,highZ,side){
  let extreme=side<0?Infinity:-Infinity;
  const add=x=>{extreme=side<0?Math.min(extreme,x):Math.max(extreme,x);};
  for(let i=0;i<boundary.length;i++){
    const [x,z]=boundary[i],[u,v]=boundary[(i+1)%boundary.length];
    if(z>=lowZ && z<=highZ)add(x);
    for(const cut of [lowZ,highZ])if((z<cut)!==(v<cut))add(x+(u-x)*(cut-z)/(v-z));
  }
  return extreme;
}
function fitBeach(h,props){
  const bb=new T.Box2().setFromPoints(h.boundary.map(([x,z])=>new T.Vector2(x,z)));
  const cx=(bb.min.x+bb.max.x)/2,cz=(bb.min.y+bb.max.y)/2;
  const halfX=(bb.max.x-bb.min.x)/2,halfZ=(bb.max.y-bb.min.y)/2;
  let rx=halfX+3.6,rz=halfZ+2.6;
  const anchors=h.boundary.map(([x,z])=>[x,z,.35]);
  for(const p of props){
    let z=cz+p.zFraction*halfZ;
    for(const c of h.crossings||[]){
      if(z+p.extent.max.z>c.farZ && z+p.extent.min.z<c.nearZ){
        z=z>(c.nearZ+c.farZ)/2?c.nearZ-p.extent.min.z+1.3:c.farZ-p.extent.max.z-1.3;
      }
    }
    const edge=sideAt(h.boundary,z+p.extent.min.z,z+p.extent.max.z,p.side);
    const x=edge+p.side*(.32+p.offset)-(p.side<0?p.extent.max.x:p.extent.min.x);
    p.obj.position.set(x,0,z);anchors.push([x,z,p.support]);
  }
  function radial(x,z){
    const u=(x-cx)/rx,v=(z-cz)/rz;
    return Math.hypot(u,v)/polar(Math.atan2(v,u));
  }
  let grow=1;
  for(const [x,z,r] of anchors){
    for(let i=0;i<8;i++){
      const a=i*TAU/8;grow=Math.max(grow,radial(x+r*Math.cos(a),z+r*Math.sin(a))/.917);
    }
  }
  // Most added space is to the sides of the green, where the beach furniture sits.
  // First grow across the green; refit the two axes together if a cap still protrudes.
  rx*=grow;grow=1;
  for(const [x,z,r] of anchors)for(let i=0;i<8;i++){
    const a=i*TAU/8;grow=Math.max(grow,radial(x+r*Math.cos(a),z+r*Math.sin(a))/.917);
  }
  rx*=grow;rz*=grow;
  for(const p of props){
    const {x,z}=p.obj.position,r=radial(x,z),a=Math.atan2((z-cz)/rz,(x-cx)/rx);
    const k=Math.max(1,shoreLevels.findIndex(level=>level[0]>=r));
    const [ra,ya]=shoreLevels[k-1],[rb,yb]=shoreLevels[k];
    const y=T.MathUtils.lerp(ya,yb,T.MathUtils.clamp((r-ra)/(rb-ra),0,1))+.018*Math.sin(a*11)*r;
    p.obj.position.y=y;p.box.copy(p.extent).translate(p.obj.position);p.shadow.position.set(x,y+.012,z);
  }
  return {cx,cz,rx,rz};
}
function tidalBanks(parent,isle,cuts,theme){
  const pos=[],colors=[],indices=[],{cx,cz,rx,rz}=isle;
  const sand=new T.Color(theme==='volcano'?'#ac8274':'#e9be84'),wet=new T.Color('#9b8974');
  for(const cut of cuts)if(cut.x>cut.y)for(const side of [-1,1]){
    const samples=Math.ceil(rx*2.6/.26);
    for(let j=0;j<=samples;j++){
      const x=cx+(j/samples-.5)*rx*2.6;
      const flare=Math.min(2.2,Math.max(0,cut.z-x,x-cut.w)*.23)*(.88+.12*Math.sin(.7*x));
      const z=(side>0?cut.x:cut.y)+side*flare,ux=(x-cx)/rx,uz=(z-cz)/rz,a=Math.atan2(uz,ux);
      const r=Math.hypot(ux,uz)/polar(a);
      const k=shoreLevels.findIndex(level=>level[0]>=r);
      const [ra,ya]=shoreLevels[Math.max(0,k-1)],[rb,yb]=shoreLevels[Math.max(0,k)];
      const top=k<0?-1.72:T.MathUtils.lerp(ya,yb,T.MathUtils.clamp((r-ra)/(rb-ra||1),0,1))+.018*Math.sin(a*11)*r;
      const start=pos.length/3;
      for(const [depth,inset,tint] of [[0,.015,sand],[.14,-.05,sand],[.72,-.085,wet],[1.25,-.10,wet]]){
        pos.push(x,top-depth,z+side*inset);colors.push(tint.r,tint.g,tint.b);
      }
      if(j)for(let k=0;k<3;k++){const i=start+k;indices.push(i-4,i-3,i,i,i-3,i+1);}
    }
  }
  if(!pos.length)return;
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();
  const banks=mesh(g,cliffRock);banks.receiveShadow=true;parent.add(banks);
}
function makeWater(scene,channels) {
  const water=new T.ShaderMaterial({uniforms:{time:{value:0},isle:{value:new T.Vector4(0,0,6.7,9.25)},channels},vertexShader:`
    varying vec3 vWorld;
    void main(){vec4 wp=modelMatrix*vec4(position,1.);vWorld=wp.xyz;gl_Position=projectionMatrix*viewMatrix*wp;}`,
    fragmentShader:`
    varying vec3 vWorld; uniform float time; uniform vec4 isle; uniform vec4 channels[4];
    float wave(vec2 p){return sin(p.x*1.81+p.y*.83+time*.58)+.67*sin(p.y*2.71-p.x*.52-time*.49)+.31*sin(p.x*3.37-p.y*1.25+time*.41);}
    void main(){
      vec2 p=vWorld.xz; vec2 q=(p-isle.xy)/isle.zw;float a=atan(q.y,q.x);
      float shore=length(q)/(1.+.068*sin(3.*a+.8)+.048*cos(5.*a-.5)+.023*sin(7.*a+.3));
      vec3 deep=vec3(.043,.638,.72), shallow=vec3(.27,.82,.79), beach=vec3(.67,.91,.79);
      float depth=smoothstep(1.13,2.8,shore);
      vec3 col=mix(shallow,deep,depth*.88);
      col=mix(beach,col,smoothstep(1.015,1.35,shore));
      col+=.026*sin(p.x*.19+p.y*.11)+.015*sin(p.y*.55-p.x*.21);
      vec2 jig=.29*vec2(sin(p.y*.96+time*.38),cos(p.x*.77+time*.32));
      float line=abs(wave(p*1.32+jig));float caustic=(1.-smoothstep(.017,.12,line))*(.45+.55*smoothstep(-.7,.8,sin(p.x+p.y*.42)));
      col+=vec3(.10,.12,.08)*caustic*(1.-.75*depth);
      float d=shore+.007*sin(a*29.+time)+.003*sin(a*73.-time*1.4);
      float edge=1.-smoothstep(.003,.012,abs(d-(1.052+.007*sin(time*1.3))));
      float foam=(1.-smoothstep(.001,.006,abs(d-(1.109+.009*sin(time+a*6.)))))*smoothstep(-.25,.75,sin(a*11.+time*.6));
      col=mix(col,vec3(.91,1.,.92),edge*.92+foam*.62);
      float fleck=pow(max(0.,sin(2.7*p.x+.7*p.y+time*.35)*sin(p.y*7.-p.x*.41-time*.7)),28.);
      col+=vec3(.22,.21,.13)*fleck;
      float fog=1.-exp(-.009*max(0.,length(p)-24.));col=mix(col,vec3(.74,.92,.94),fog);
      for(int i=0;i<4;i++){
        vec4 cut=channels[i];
        float flare=min(2.2,max(0.,max(cut.z-p.x,p.x-cut.w))*.23)*(.88+.12*sin(.7*p.x));
        if(cut.x>cut.y && p.y<cut.x+flare && p.y>cut.y-flare){
          float shoreMix=1.-smoothstep(.01,.15,min(cut.x+flare-p.y,p.y-cut.y+flare));
          col=mix(col,mix(vec3(.07,.65,.72),vec3(.63,.94,.86),caustic*.40+shoreMix*.55),1.-smoothstep(.85,1.12,shore));
        }
      }
      gl_FragColor=vec4(col,1.);
    }`});
  const sea=mesh(new T.PlaneGeometry(1200,1200),water);sea.rotation.x=-Math.PI/2;put(scene,sea,0,-1.36,0);return water;
}
function distant(scene,x,z,scale,seed) {
  const g=new T.Group();island(g,4,2.7,seed);put(g,palm(4.15,seed),-.6,-.44,.2);put(g,palm(2.85,seed+4),1.6,-.45,-.4);
  put(g,rocks(2.2,seed+1),-1.8,-.46,-.3);put(g,planting(1.65,seed+3),.4,-.45,.2);
  g.scale.setScalar(scale);put(scene,g,x,-1.36+1.28*scale,z);
}
function sailboat(scene) {
  const g=new T.Group(), hull=mesh(new T.SphereGeometry(1,32,16),cream);hull.scale.set(.49,.24,1.3);put(g,hull,0,.08,0);
  put(g,mesh(new T.CylinderGeometry(.025,.035,2.7,10),wood),0,1.43,0);
  function sail(coords,material) {
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));geo.computeVertexNormals();g.add(mesh(geo,material));
  }
  sail([0,.62,.05, 0,2.71,.05, .16,.62,1.06],mat('#fff2c7',{side:T.DoubleSide}));
  sail([0,.57,-.04, 0,2.36,-.04, .12,.57,-.9],mat('#ff7d66',{side:T.DoubleSide}));
  g.rotation.y=-.78;g.scale.setScalar(.88);return put(scene,g,1.04,-1.28,-15.4);
}
export class World {
  constructor(canvas,courseArray) {
    this.canvas=canvas;this.renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));
    this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=T.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate=false;this.renderer.shadowMap.needsUpdate=true;
    this.renderer.outputColorSpace=T.SRGBColorSpace;
    this.scene=new T.Scene();this.scene.background=new T.Color('#b9edf1');this.scene.fog=new T.FogExp2('#c2e9e5',.009);
    this.camera=new T.PerspectiveCamera(36,1,.08,650);this.target=V();this.eye=V();
    const hemi=new T.HemisphereLight('#fffae8','#8fd8d2',1.95);this.scene.add(hemi);
    const sun=new T.DirectionalLight('#fff1cf',2.26);put(this.scene,sun,-12,23,8);sun.castShadow=true;
    sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12,near:.2,far:53});
    sun.shadow.bias=-.0003;sun.shadow.normalBias=.018;this.scene.add(sun.target);
    this.channels={value:Array.from({length:4},()=>new T.Vector4())};
    this.water=makeWater(this.scene,this.channels);
    this.sun=sun;
    const land=new T.Group();this.scene.add(land);this.sand=island(land,6.7,9.25);this.props=beachDetails(land);
    // Sand below the raised green would otherwise plug the open cup above its floor.
    this.sandCut={value:new T.Vector3()};this.sand.material=sandMat.clone();
    this.sand.material.onBeforeCompile=shader=>{
      shader.uniforms.cupCut=this.sandCut;
      shader.uniforms.channels=this.channels;
      shader.vertexShader='varying vec2 sandXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nsandXZ=(modelMatrix*vec4(position,1.)).xz;');
      shader.fragmentShader='varying vec2 sandXZ; uniform vec3 cupCut; uniform vec4 channels[4];\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        if(distance(sandXZ,cupCut.xy)<cupCut.z)discard;
        for(int i=0;i<4;i++){
          vec4 cut=channels[i];
          float f=min(2.2,max(0.,max(cut.z-sandXZ.x,sandXZ.x-cut.w))*.23)*(.88+.12*sin(.7*sandXZ.x));
          if(cut.x>cut.y && sandXZ.y<cut.x+f && sandXZ.y>cut.y-f)discard;
        }`);
    };
    this.sight=new T.Ray();this.sightHit=V();
    distant(this.scene,-20,-3,.78,7);distant(this.scene,16,-38,1.45,17);distant(this.scene,-32,13,1.3,30);
    distant(this.scene,37,4,1.65,9);
    for(const [x,y,z,s] of [[-30,8,-47,4],[8,10,-62,5],[42,8,-63,6]])put(this.scene,cloud(s,s),x,y,z);
    this.boat=sailboat(this.scene);
    const dimples=ballTexture();this.balls=['#fffdf1','#ffa83f'].map(color=>{
      const m=mesh(new T.SphereGeometry(RADIUS,48,32),mat(color,{map:dimples,bumpMap:dimples,bumpScale:.012,roughness:.34}));this.scene.add(m);return m;
    });
    this.shades=this.balls.map(()=>{const m=mesh(new T.CircleGeometry(RADIUS*.98,32),new T.MeshBasicMaterial({color:'#294d27',transparent:true,opacity:.27,depthWrite:false}));m.rotation.x=-Math.PI/2;this.scene.add(m);return m;});
    this.putter=new T.Group();this.scene.add(this.putter);
    const head=mesh(new T.CapsuleGeometry(.071,.39,8,20),mat('#334a47',{metalness:.45,roughness:.26}));head.rotation.z=Math.PI/2;head.scale.z=1.28;put(this.putter,head,0,.10,0);
    const line=mesh(new T.BoxGeometry(.025,.016,.11),cream);put(this.putter,line,0,.168,0);
    const shaft=new T.CurvePath();shaft.add(new T.LineCurve3(V(-.15,.12,0),V(-.57,1.78,.22)));
    this.putter.add(mesh(new T.TubeGeometry(shaft,1,.026,12,false),mat('#dce8e0',{metalness:.4,roughness:.25})));
    const handle=new T.LineCurve3(V(-.49,1.47,.178),V(-.64,2.05,.258));this.putter.add(mesh(new T.TubeGeometry(handle,1,.046,16,false),deep));
    this.remoteClub=this.putter.clone(true);this.remoteClub.traverse(m=>{if(m.isMesh){
      m.material=m.material.clone();m.material.color.lerp(new T.Color('#e48133'),.36);
      m.material.transparent=true;m.material.opacity=.72;m.material.depthWrite=false;
    }});this.scene.add(this.remoteClub);
    this.dots=[];const dotMat=new T.MeshBasicMaterial({color:'#fffee5',transparent:true,opacity:.78});
    for(let i=0;i<10;i++){const m=mesh(new T.CircleGeometry(.035,16),dotMat);m.rotation.x=-Math.PI/2;this.scene.add(m);this.dots.push(m);}
    this.hole=-1;this.game=false;this.showContours=false;this.snap=true;
    this.setCourse(courseArray);
    this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(canvas.parentElement);this.resize();
  }
  resize(){const r=this.canvas.parentElement.getBoundingClientRect();this.w=Math.max(1,r.width);this.h=Math.max(1,r.height);this.renderer.setSize(this.w,this.h,false);this.camera.aspect=this.w/this.h;this.camera.updateProjectionMatrix();this.snap=true;}
  setCourse(courseArray){
    if(this.course===courseArray)return;
    this.course=courseArray;this.hole=-1;this.select(0);
  }
  select(index){
    if(this.hole===index)return;
    const h=this.course[index];
    if(!h)return;
    if(this.layout){
      this.scene.remove(this.layout);
      this.layout.traverse(m=>{if(m.isInstancedMesh)m.dispose();m.geometry?.dispose();});
      const materials=new Set();
      for(const group of [this.art.group,this.expedition.group,this.landmarks]){
        group.traverse(m=>{if(m.material)for(const mat of [].concat(m.material))materials.add(mat);});
      }
      for(const material of materials)material.dispose();
      this.flagMesh.material.map.dispose();this.flagMesh.material.dispose();
    }
    this.hole=index;this.layout=new T.Group();this.scene.add(this.layout);course(this.layout,h);
    this.art=buildAdventureArt(h);this.layout.add(this.art.group);
    this.expedition=buildExpeditionArt(h);this.layout.add(this.expedition.group);
    this.pin=new T.Group();this.pin.position.y=cupHeight(h);this.layout.add(this.pin);
    this.flagMesh=flag(this.pin,h,index);
    this.isle=fitBeach(h,this.props);
    this.landmarks=buildLandmarks(h,this.isle);this.layout.add(this.landmarks);
    this.sightBlockers=this.props.concat(this.landmarks.children.map(obj=>({obj,box:new T.Box3().setFromObject(obj)})));
    this.channels.value.forEach((v,i)=>{
      const c=h.crossings?.[i];
      if(!c){v.set(0,0,0,0);return;}
      v.set(c.nearZ,c.farZ,sideAt(h.boundary,c.farZ,c.nearZ,-1)-.6,sideAt(h.boundary,c.farZ,c.nearZ,1)+.6);
    });
    tidalBanks(this.layout,this.isle,this.channels.value,h.theme);
    const palette=h.theme==='volcano'?['#b1e6c8','#7d5269','#d4a999']:
      h.theme==='ruins'?['#f2f4c1','#ce9d66','#ffedc9']:['#cefff0','#669fa8','#fff5df'];
    grass.color.set(palette[0]);railPink.color.set(palette[1]);this.sand.material.color.set(palette[2]);
    const {cx,cz,rx,rz}=this.isle;
    this.resetInspection();
    this.boat.position.z=cz-rz*1.18-3;
    this.sand.scale.set(rx/6.7,1,rz/9.25);this.sand.position.set(cx,0,cz);
    this.water.uniforms.isle.value.set(cx,cz,rx,rz);
    this.sandCut.value.set(...h.cup,platformAt(h,...h.cup)?0:CUP_RADIUS+LIP_RADIUS);
    const span=Math.max(rx,rz)+3,shadowCam=this.sun.shadow.camera;
    Object.assign(shadowCam,{left:-span,right:span,top:span,bottom:-span});shadowCam.updateProjectionMatrix();
    shadowCam.far=Math.max(53,span*4);shadowCam.updateProjectionMatrix();
    const distance=Math.max(1,span/19);
    this.sun.target.position.set(cx,0,cz);this.sun.position.set(cx-12*distance,23*distance,cz+8*distance);
    this.renderer.shadowMap.needsUpdate=true;this.snap=true;
  }
  resetInspection(){
    this.inspectYaw=.66;this.inspectPitch=.65;this.inspectZoom=1;
    this.inspectX=this.isle.cx;this.inspectZ=this.isle.cz;
  }
  fitDistance(){
    const fit=Math.max(this.isle.rx/7.7,this.isle.rz/9.35),aspect=this.w/this.h;
    return fit*(this.game?Math.max(21.5,20/aspect):this.w<700?Math.max(24,24.7/aspect):Math.max(24.3,30/aspect));
  }
  resetStance(aim){
    this.inspectYaw=-aim;this.inspectPitch=.74;this.inspectZoom=6.4/this.fitDistance();this.snap=true;
  }
  zoomInspection(factor){
    this.inspectZoom=T.MathUtils.clamp(this.inspectZoom*factor,2.2/this.fitDistance(),1.8);
  }
  dragInspection(dx,dy,pan=false){
    if(!pan){
      this.inspectYaw-=dx*.006;this.inspectPitch=T.MathUtils.clamp(this.inspectPitch+dy*.006,.09,1.52);return;
    }
    const scale=this.fitDistance()*this.inspectZoom*.68/this.h;
    const c=Math.cos(this.inspectYaw),s=Math.sin(this.inspectYaw);
    this.inspectX=T.MathUtils.clamp(this.inspectX-scale*(dx*c+dy*s),this.isle.cx-this.isle.rx,this.isle.cx+this.isle.rx);
    this.inspectZ=T.MathUtils.clamp(this.inspectZ+scale*(dx*s-dy*c),this.isle.cz-this.isle.rz,this.isle.cz+this.isle.rz);
  }
  poseClub(club,h,ball,angle,swing){
    const f=V(Math.sin(angle),0,-Math.cos(angle)),r=V(Math.cos(angle),0,Math.sin(angle));
    club.position.set(ball.x,0,ball.z).addScaledVector(f,-.24-(swing?.back||0)).addScaledVector(r,swing?.offset||0);
    const {height,dx,dz}=surfaceAt(h,club.position.x,club.position.z);
    const atop=Math.max(0,ball.y-RADIUS-surfaceAt(h,ball.x,ball.z).height);
    club.position.y=height+atop+Math.min(.18,(swing?.back||0)**2*.065);
    club.quaternion.setFromUnitVectors(up,V(-dx,1,-dz).normalize());
    club.rotateY(-angle-(swing?.face||0));
  }
  render(time,dt,s,aim,swing,role=0,friendStance=null) {
    const h=this.course[this.hole], menu=!this.game,local=s?.balls[role],other=s?.balls[1-role];
    const overview=menu;
    const b=local || {x:h.tee[0],y:surfaceAt(h,...h.tee).height+RADIUS,z:h.tee[1]},narrow=this.w<700;
    const f=V(Math.sin(aim),0,-Math.cos(aim));
    const target=V(),eye=V();
    const a=this.inspectYaw,pitch=this.inspectPitch,dist=this.fitDistance()*this.inspectZoom;
    let offsetX=0,offsetY=0;
    if(menu){
      const height=surfaceAt(h,this.inspectX,this.inspectZ).height;
      target.set(this.inspectX,height+.32,this.inspectZ);
      offsetX=narrow?0:-.175;offsetY=narrow?-.16:.045;
    }else{
      // Lead the ball slightly into the frame so the player can read the approach.
      const lead=Math.min(dist*.13,2.8);
      target.set(b.x-Math.sin(a)*lead,b.y+.07,b.z-Math.cos(a)*lead);
    }
    this.camera.setViewOffset(this.w,this.h,this.w*offsetX,this.h*offsetY,this.w,this.h);
    this.target.lerp(target,this.snap?1:1-Math.exp(-dt*14));
    eye.set(this.target.x+Math.sin(a)*dist*Math.cos(pitch),this.target.y+dist*Math.sin(pitch),this.target.z+Math.cos(a)*dist*Math.cos(pitch));
    eye.y=Math.max(eye.y,featureBelow(h,eye.x,eye.z).height+.28);
    this.eye.copy(eye);this.camera.position.copy(eye);this.camera.lookAt(this.target);this.snap=false;
    this.viewPitch=Math.atan2(eye.y-this.target.y,dist*Math.cos(pitch));
    // Close stances can place the camera inside a palm canopy. Keep the
    // sightline to the ball clear while retaining the rest of the beach.
    const toBall=(overview?this.target.clone():V(b.x,b.y,b.z)).sub(this.eye), ballDistance=toBall.length();
    this.sight.set(this.eye,toBall.normalize());
    this.sightBlockers.forEach(({obj,box})=>{
      obj.visible=(overview&&this.inspectZoom>=.9&&this.inspectPitch>.4) || !(box.containsPoint(this.eye) || (this.sight.intersectBox(box,this.sightHit)&&this.sightHit.distanceTo(this.eye)<ballDistance));
    });
    this.balls.forEach((m,i)=>{
      const ball=s?.balls[i] || (i===0?b:null);
      m.visible=!!ball && (!ball.done || ball.sunk);this.shades[i].visible=m.visible;
      if(!m.visible)return;
      const dest=V(ball.x,ball.y,ball.z);const travel=dest.clone().sub(m.position);
      if(travel.length()<1){m.rotation.x+=travel.z/RADIUS;m.rotation.z-=travel.x/RADIUS;}
      if(ball.spin)m.rotation.y+=ball.spin*dt;
      m.position.copy(dest);
      const ground=featureBelow(h,ball.x,ball.z),air=Math.max(0,ball.y-ground.height-RADIUS),shade=this.shades[i];
      const supported=ground.platform||(!channelAt(h,ball.z)&&!jumpGapAt(h,ball.x,ball.z));
      shade.visible=ball.y>=ground.height && !!supported && Math.hypot(ball.x-h.cup[0],ball.z-h.cup[1])>CUP_RADIUS+.03;
      shade.position.set(ball.x,ground.height+.009,ball.z);shade.quaternion.setFromUnitVectors(diskNormal,V(-ground.dx,1,-ground.dz).normalize());
      shade.material.opacity=.27/(1+air*2.4);shade.scale.setScalar(1+Math.min(.55,air*.33));
    });
    const ready=local?.phase==='ready';
    this.putter.visible=!!ready&&!overview;
    if(this.putter.visible)this.poseClub(this.putter,h,b,aim,swing);
    this.remoteClub.visible=!!friendStance&&other?.phase==='ready'&&(overview||Math.hypot(b.x-other.x,b.z-other.z)>.8||Math.abs(friendStance.back)>.08);
    if(this.remoteClub.visible)this.poseClub(this.remoteClub,h,other,friendStance.aim,friendStance);
    let lineVisible=!!ready;
    const stancePlatform=ready?platformAt(h,b.x,b.z):null;
    this.dots.forEach((m,i)=>{
      m.visible=lineVisible;if(!m.visible)return;
      const x=b.x+f.x*(.4+i*.22),z=b.z+f.z*(.4+i*.22),g=featureBelow(h,x,z);
      const blocked=g.height>b.y&&(g.bumper||(g.platform&&g.platform!==stancePlatform));
      lineVisible=onGreen(h.boundary,x,z)&&Math.hypot(x-h.cup[0],z-h.cup[1])>CUP_RADIUS+LIP_RADIUS&&!blocked;
      m.visible=lineVisible&&!!(g.platform||(!channelAt(h,z)&&!jumpGapAt(h,x,z)));
      m.position.set(x,g.height+.012,z);m.quaternion.setFromUnitVectors(diskNormal,V(-g.dx,1,-g.dz).normalize());
    });
    // Lift the flagstick out of play as either ball approaches the rim.
    const pinVisible=menu||!s?.balls.some(ball=>(!ball.done||ball.sunk)&&Math.hypot(ball.x-h.cup[0],ball.y-RADIUS-this.pin.position.y,ball.z-h.cup[1])<1.9);
    if(this.pin.visible!==pinVisible){this.pin.visible=pinVisible;this.renderer.shadowMap.needsUpdate=true;}
    const arr=this.flagMesh.geometry.attributes.position;
    for(let i=0;i<arr.count;i++){const x=arr.getX(i);arr.setZ(i,x*(.12*Math.sin(x*5-time*2.5)+.055*Math.cos(x*8-time*1.9)));}arr.needsUpdate=true;
    this.water.uniforms.time.value=time;this.boat.rotation.z=Math.sin(time*.8)*.04;this.boat.position.y=-1.28+Math.sin(time)*.045;
    contours.value=this.game&&this.showContours?1:0;
    this.art.update(s?s.time:time);
    this.expedition.update(s?s.time:time,s?.balls||[]);
    poolWater.uniforms.t.value=time;
    this.renderer.render(this.scene,this.camera);
  }
}
