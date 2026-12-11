import * as T from '../vendor/three.module.js';
import {surfaceAt} from './layouts.js?v=6';
import {platformFootprint,platformSurface} from './platforms.js?v=6';

const palettes={
  harbor:['#395e60','#ad784e','#268c89','#ffdda0','#fff0bf'],
  ruins:['#636b4d','#bda477','#50897c','#dbc38d','#fff0bf'],
  volcano:['#36394c','#66647a','#c57148','#eab579','#ffebba'],
};
const themes=Object.fromEntries(Object.entries(palettes).map(([name,colors])=>
  [name,colors.map(c=>new T.Color(c))]));
const casing=new T.MeshStandardMaterial({vertexColors:true,roughness:.79,side:T.DoubleSide});
casing.onBeforeCompile=shader=>{
  shader.vertexShader='varying vec2 facing;\n'+shader.vertexShader.replace('#include <uv_vertex>',
    '#include <uv_vertex>\nfacing=uv;');
  shader.fragmentShader='varying vec2 facing;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    if(facing.x >= 0.) {
      // Staggered joints keep the construction readable at ball height.
      float row=floor(facing.y);
      vec2 p=vec2(facing.x+.5*mod(row,2.),facing.y);
      vec2 cell=fract(p), dist=min(cell,1.-cell), aa=max(fwidth(facing),vec2(.002));
      vec2 clear=smoothstep(vec2(.007,.039)-aa,vec2(.007,.039)+aa,dist);
      float variation=fract(sin(dot(floor(p),vec2(12.37,37.67)))*972.41);
      float joint=min(clear.x,clear.y);
      diffuseColor.rgb*=mix(.74,.96+.075*variation,joint);
    }`);
};

function insetNormals(ring){
  const area=ring.reduce((s,[x,z],i)=>{
    const [bx,bz]=ring[(i+1)%ring.length];return s+x*bz-bx*z;
  },0);
  const side=area>=0?1:-1;
  const inward=ring.map(([x,z],i)=>{
    const [nx,nz]=ring[(i+1)%ring.length],length=Math.hypot(nx-x,nz-z)||1;
    return [side*(z-nz)/length,side*(nx-x)/length];
  });
  return inward.map(([nx,nz],i)=>{
    const [px,pz]=inward[(i+ring.length-1)%ring.length];
    const denominator=Math.max(.35,1+nx*px+nz*pz);
    return [(nx+px)/denominator,(nz+pz)/denominator];
  });
}

// One mesh holds the themed faces, flush coping, and painted landing marks
// for all terraces. The open edges are the collider outline.
export function addPlatformTrim(parent,hole){
  if(!hole.platforms?.length)return;
  const positions=[],normals=[],colors=[],uv=[],indices=[];
  const [foot,body,band,coping,chalk]=themes[hole.theme]||themes.harbor;
  const ground=([x,z])=>surfaceAt(hole,x,z).height;
  function quad(points,color,normal,coords){
    const start=positions.length/3;
    for(let i=0;i<4;i++){
      positions.push(...points[i]);normals.push(...normal);colors.push(color.r,color.g,color.b);
      uv.push(...(coords?.[i]||[-1,0]));
    }
    const [a,b,c]=points;
    const abx=b[0]-a[0],aby=b[1]-a[1],abz=b[2]-a[2],acx=c[0]-a[0],acy=c[1]-a[1],acz=c[2]-a[2];
    const winding=normal[0]*(aby*acz-abz*acy)+normal[1]*(abz*acx-abx*acz)+normal[2]*(abx*acy-aby*acx);
    if(winding>=0)indices.push(start,start+1,start+2,start,start+2,start+3);
    else indices.push(start,start+2,start+1,start,start+3,start+2);
  }
  for(const p of hole.platforms){
    const ring=p.ring,inset=insetNormals(ring);
    const angle=p.angle||0,forward=[Math.sin(angle),-Math.cos(angle)],right=[Math.cos(angle),Math.sin(angle)];
    const top=([x,z])=>platformSurface(p,hole,x,z).height;
    let perimeter=0;
    for(let i=0;i<ring.length;i++){
      const j=(i+1)%ring.length,a=ring[i],b=ring[j],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
      if(length<.00001)continue;
      const nx=-(inset[i][0]+inset[j][0]),nz=-(inset[i][1]+inset[j][1]),nl=Math.hypot(nx,nz)||1;
      const normal=[nx/nl,0,nz/nl],parts=Math.ceil(length/.16);
      function point(t,margin=0){
        return [a[0]+dx*t+(inset[i][0]+(inset[j][0]-inset[i][0])*t)*margin,
          a[1]+dz*t+(inset[i][1]+(inset[j][1]-inset[i][1])*t)*margin];
      }
      for(let k=0;k<parts;k++){
        const ts=[k/parts,(k+1)/parts],ends=ts.map(t=>point(t));
        const heights=ends.map(top),floors=ends.map(ground);
        const level=(n,layer)=>{
          const height=heights[n],depth=Math.max(.001,height-floors[n]);
          return [floors[n]-.012,floors[n]+Math.min(.09,depth*.11),height-Math.min(.155,depth*.24),
            height-Math.min(.095,depth*.145),height-Math.min(.051,depth*.074),height][layer];
        };
        const accent=p.landing&&normal[0]*forward[0]+normal[2]*forward[1]<-.52&&
          Math.abs((ends[0][0]-p.landing[0])*right[0]+(ends[0][1]-p.landing[1])*right[1])<.80;
        const paint=[foot,body,foot,accent?chalk:band,coping];
        for(let layer=0;layer<5;layer++){
          const points=[],coords=[];
          for(const [n,l] of [[0,layer],[1,layer],[1,layer+1],[0,layer+1]]){
            const [x,z]=ends[n],height=level(n,l);points.push([x,height,z]);
            coords.push([(perimeter+ts[n]*length)/(hole.theme==='harbor'?1.52:1.04),
              (height-p.top)/(hole.theme==='harbor'?.19:.29)]);
          }
          quad(points,paint[layer],normal,layer===1?coords:null);
        }
        // The pale outer curb and fine dark inlay are painted level with the grass.
        for(const [outside,inside,color] of [[0,.065,coping],[.065,.087,band]]){
          const points=[[ts[0],outside],[ts[1],outside],[ts[1],inside],[ts[0],inside]].map(([t,d])=>{
            const s=point(t,d);return [s[0],top(s)+.005,s[1]];
          });
          quad(points,color,[0,1,0]);
        }
      }
      perimeter+=length;
    }
    if(!p.landing)continue;
    function mark(ax,az,bx,bz){
      const length=Math.hypot(bx-ax,bz-az),sx=-(bz-az)*.034/length,sz=(bx-ax)*.034/length;
      const points=[[ax+sx,az+sz],[bx+sx,bz+sz],[bx-sx,bz-sz],[ax-sx,az-sz]].map(([across,along])=>{
        const x=p.landing[0]+across*right[0]+along*forward[0],z=p.landing[1]+across*right[1]+along*forward[1];
        return [x,top([x,z])+.009,z];
      });
      // A short or clipped green can have a landing mark very near its rim.
      // Only paint a complete bracket on a playable patch.
      if(points.every(([x,,z])=>platformFootprint(p,x,z)&&Math.hypot(x-hole.cup[0],z-hole.cup[1])>.49)){
        quad(points,chalk,[0,1,0]);
      }
    }
    for(const side of [-1,1]){
      mark(.71*side,-.32,.71*side,.18);
      mark(.71*side,-.29,.45*side,-.29);
    }
  }
  const g=new T.BufferGeometry();g.setIndex(indices);
  for(const [name,values,size] of [['position',positions,3],['normal',normals,3],['color',colors,3],['uv',uv,2]]){
    g.setAttribute(name,new T.Float32BufferAttribute(values,size));
  }
  const trim=new T.Mesh(g,casing);trim.castShadow=trim.receiveShadow=true;parent.add(trim);
}
