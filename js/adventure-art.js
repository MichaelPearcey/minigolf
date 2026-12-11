import * as T from '../vendor/three.module.js';
import {rampLip,surfaceAt} from './layouts.js?v=6';
import {playableSurface} from './platforms.js?v=6';
import {moverPose,TUBE_WALL} from './hazards.js?v=6';

const TAU=Math.PI*2, UP=new T.Vector3(0,1,0);
const colors=Object.fromEntries(Object.entries({
  enamel:'#f26843', orange:'#ff9947', cream:'#ffedc1', ivory:'#fff9dc',
  deep:'#174d52', teal:'#237a7b', aqua:'#69decf', brass:'#eab163',
  glass:'#79e5e6', glint:'#dcffff', deck:'#389e90', deckStripe:'#35988a',
}).map(([name,hex])=>[name,new T.Color(hex)]));

// Combine painted panels and trim into a single draw per material.
function batch(){
  return {positions:[],normals:[],colors:[],indices:[]};
}
function vertex(b,x,y,z,nx,ny,nz,color){
  b.positions.push(x,y,z);b.normals.push(nx,ny,nz);b.colors.push(color.r,color.g,color.b);
  return b.positions.length/3-1;
}
function quad(b,a,c,d,e,reverse=false){
  if(reverse)b.indices.push(a,d,c,a,e,d);
  else b.indices.push(a,c,d,a,d,e);
}
function addMesh(group,b,settings={}){
  if(!b.indices.length)return null;
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(b.positions,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(b.normals,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(b.colors,3));
  geometry.setIndex(b.indices);
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.12,...settings});
  const mesh=new T.Mesh(geometry,material);mesh.receiveShadow=true;group.add(mesh);return mesh;
}

// Each pair of points is a cross-section of one thin painted marking.
function turfStrip(b,hole,sections,color,lift=.009,sample=surfaceAt){
  let last;
  for(const pair of sections){
    const section=pair.map(([x,z])=>{
      const {height,dx,dz}=sample(hole,x,z),length=Math.hypot(dx,1,dz);
      return vertex(b,x,height+lift,z,-dx/length,1/length,-dz/length,color);
    });
    if(last){
      const p=b.positions,i=3*last[0],j=3*last[1],k=3*section[1];
      const up=(p[j+2]-p[i+2])*(p[k]-p[i])-(p[j]-p[i])*(p[k+2]-p[i+2]);
      quad(b,last[0],last[1],section[1],section[0],up<0);
    }
    last=section;
  }
}
function rampPaint(b,hole,ramp){
  const {x,z,angle,width,length}=ramp,s=Math.sin(angle),c=Math.cos(angle);
  const sample=ramp.base>0?playableSurface:surfaceAt;
  const coords=(across,along)=>[x+c*across+s*along,z+s*across-c*along];
  const edge=width*.5-Math.min(.36,width*.18)-.02;
  const lip=rampLip(ramp),rows=Math.ceil(lip/.06);
  // Slender alternating ribs give the launch face a distinct coated deck.
  for(let i=0;i<8;i++){
    const left=edge*(i/4-1),right=edge*((i+1)/4-1);
    const stations=Array.from({length:rows+1},(_,j)=>{
      const along=.055+(lip-.08)*j/rows;
      return [coords(left,along),coords(right,along)];
    });
    turfStrip(b,hole,stations,i%2?colors.deck:colors.deckStripe,.006,sample);
  }
  function stripe(a0,t0,a1,t1,thickness,color){
    const da=a1-a0,dt=t1-t0,dist=Math.hypot(da,dt);
    const dw=thickness*.5*dt/dist,dl=-thickness*.5*da/dist;
    const n=Math.ceil(dist/.04);
    const pairs=Array.from({length:n+1},(_,i)=>{
      const a=a0+da*i/n,t=t0+dt*i/n;
      return [coords(a-dw,t-dl),coords(a+dw,t+dl)];
    });
    turfStrip(b,hole,pairs,color,.015,sample);
  }
  for(const side of [-1,1]){
    const rail=side*edge;
    stripe(rail,.055,rail,lip-.025,.062,colors.deep);
    stripe(rail-side*.045,.085,rail-side*.045,lip-.04,.043,colors.cream);
    for(let tick=0;tick<3;tick++){
      const t=(.68+tick*.075)*length;
      stripe(rail-side*.096,t,rail-side*.096,Math.min(lip-.06,t+length*.044),.052,colors.orange);
    }
  }
  for(const at of [.29,.46,.63]){
    const sections=[];
    for(let i=-12;i<=12;i++){
      const a=width*.24*i/12,t=length*at+.19*(1-Math.abs(i)/12);
      sections.push([coords(a,t-.035),coords(a,t+.035)]);
    }
    turfStrip(b,hole,sections,colors.ivory,.015,sample);
  }
  stripe(-edge+.08,lip-.07,edge-.08,lip-.07,.038,colors.orange);
}

function framesFor(points){
  const centers=points.map(p=>new T.Vector3(...p)),frames=[],turn=new T.Quaternion();
  let length=0;
  for(let i=0;i<centers.length;i++){
    const center=centers[i],prev=frames[i-1];
    const axis=centers[Math.min(i+1,centers.length-1)].clone().sub(centers[Math.max(i-1,0)]).normalize();
    let u;
    if(prev){
      length+=center.distanceTo(prev.center);
      u=prev.u.clone().applyQuaternion(turn.setFromUnitVectors(prev.axis,axis));
    }else{
      u=new T.Vector3().crossVectors(Math.abs(axis.y)>.99?new T.Vector3(0,0,1):UP,axis).normalize();
    }
    const v=axis.clone().cross(u).normalize();
    frames.push({center,axis,u:v.clone().cross(axis).normalize(),v,length});
  }
  return frames;
}
function betweenFrames(frames,distance){
  const i=frames.findIndex(f=>f.length>=distance);
  if(i===0)return frames[0];
  if(i<0)return frames[frames.length-1];
  const a=frames[i-1],b=frames[i],t=(distance-a.length)/(b.length-a.length);
  const axis=a.axis.clone().lerp(b.axis,t).normalize(),v=a.v.clone().lerp(b.v,t).normalize();
  const u=v.clone().cross(axis).normalize();
  return {center:a.center.clone().lerp(b.center,t),u,v:axis.clone().cross(u),axis};
}
function radialVertex(b,f,angle,radius,color,radialNormal=1,axialNormal=0){
  const c=Math.cos(angle),s=Math.sin(angle);
  const x=f.u.x*c+f.v.x*s,y=f.u.y*c+f.v.y*s,z=f.u.z*c+f.v.z*s;
  return vertex(b,f.center.x+x*radius,f.center.y+y*radius,f.center.z+z*radius,
    x*radialNormal+f.axis.x*axialNormal,y*radialNormal+f.axis.y*axialNormal,
    z*radialNormal+f.axis.z*axialNormal,color);
}
const SIDES=64;
function tubeWall(b,frames,r,color,from=0,to=TAU,sides=SIDES,inward=false){
  let last;
  for(const f of frames){
    const row=[];
    for(let i=0;i<=sides;i++){
      row.push(radialVertex(b,f,from+(to-from)*i/sides,r,color,inward?-1:1));
    }
    if(last)for(let i=0;i<sides;i++)quad(b,last[i],last[i+1],row[i+1],row[i],inward);
    last=row;
  }
}
function tubeRim(b,frames,inner,exit){
  const length=frames[frames.length-1].length,dir=exit?-1:1;
  const sample=d=>betweenFrames(frames,exit?length-d:d);
  const lip=sample(0);
  const outer=inner+TUBE_WALL;
  for(let i=0;i<SIDES;i++){
    const a=TAU*i/SIDES,next=TAU*(i+1)/SIDES;
    // Four cream keys around each coral mouth make the opening readable in profile.
    const color=i%16<3?colors.cream:colors.enamel;
    const v0=radialVertex(b,lip,a,inner,color,0,-dir);
    const v1=radialVertex(b,lip,next,inner,color,0,-dir);
    const v2=radialVertex(b,lip,next,outer+.014,color,0,-dir);
    const v3=radialVertex(b,lip,a,outer+.014,color,0,-dir);
    quad(b,v0,v1,v2,v3,exit);
    tubeWall(b,exit?[sample(.09),lip]:[lip,sample(.09)],outer+.014,color,a,next,1);
  }
  const strip=(from,to,r,color)=>{
    const pair=[sample(from),sample(to)];
    tubeWall(b,exit?pair.reverse():pair,r,color);
  };
  strip(.090,.113,outer+.013,colors.cream);
  strip(.113,.140,outer+.010,colors.deep);
  strip(.140,.156,outer+.006,colors.brass);
  // Colored inner lining stops at the nominal playable bore.
  tubeWall(b,exit?[sample(.052),lip]:[lip,sample(.052)],inner-.001,colors.teal,0,TAU,SIDES,true);
}
function tubeArt(trim,glass,tube){
  if(tube.points.length<2)return;
  const frames=framesFor(tube.points),length=frames[frames.length-1].length,inner=tube.radius,outer=inner+TUBE_WALL;
  tubeWall(glass,frames,outer,colors.glass);
  tubeWall(glass,frames,inner,colors.glass,0,TAU,SIDES,true);
  for(const exit of [false,true])tubeRim(trim,frames,inner,exit);
  for(const angle of [-.68,Math.PI+.68]){
    tubeWall(trim,frames,outer+.002,colors.teal,angle-.022,angle+.022,2);
    tubeWall(trim,frames,outer+.002,colors.cream,angle+.024,angle+.036,1);
  }
  // Thin interrupted specular lines suggest molded glass without hiding the ball.
  for(const angle of [.85,2.24]){
    for(let start=1;start<frames.length-2;start+=9){
      tubeWall(trim,frames.slice(start,Math.min(start+6,frames.length-1)),outer+.002,
        colors.glint,angle-.009,angle+.009,1);
    }
  }
  const ribs=Math.max(2,Math.round(length/1.4));
  for(let i=1;i<ribs;i++){
    const d=length*i/ribs;
    tubeWall(trim,[betweenFrames(frames,d-.032),betweenFrames(frames,d+.032)],outer+.006,colors.teal);
    tubeWall(trim,[betweenFrames(frames,d-.013),betweenFrames(frames,d+.013)],outer+.008,colors.aqua);
  }
}

function guidePaint(b,hole,m){
  const c=Math.cos(m.angle),s=Math.sin(m.angle);
  const coords=(a,t)=>[m.x+a*c-t*s,m.z+a*s+t*c];
  if(m.mode==='slide'){
    for(const side of [-1,1]){
      const rail=side*m.half*.68;
      const n=Math.max(1,Math.ceil(2*m.amplitude/.3));
      for(let i=0;i<n;i++){
        const t=m.amplitude*(2*i/n-1),next=t+1.1*m.amplitude/n;
        turfStrip(b,hole,[[coords(rail-.020,t),coords(rail+.020,t)],
          [coords(rail-.020,next),coords(rail+.020,next)]],colors.cream);
      }
    }
  }else{
    const r=(m.half+m.r)*.80;
    for(let i=0;i<12;i++){
      const sections=[];
      for(let j=0;j<=5;j++){
        const a=TAU*(i+j*.1)/12;
        sections.push([coords((r-.017)*Math.cos(a),(r-.017)*Math.sin(a)),
          coords((r+.017)*Math.cos(a),(r+.017)*Math.sin(a))]);
      }
      turfStrip(b,hole,sections,colors.cream);
    }
  }
}
// Smooth capsule corners and rounded protective edging follow the collision profile.
function bumperModel(m){
  const b=batch(),h=m.height,r=m.r;
  const contour=[];
  for(const sign of [1,-1]){
    for(let j=0;j<=18;j++){
      const a=(sign===1?-.5:.5)*Math.PI+j*Math.PI/18;
      contour.push({cx:sign*m.half,nx:Math.cos(a),nz:Math.sin(a)});
    }
  }
  const layers=[[.0,-.045,-.65,colors.deep],[.026,-.009,-.3,colors.deep],
    [.048,0,0,colors.deep],[.091,0,0,colors.teal],[.095,-.007,0,colors.cream],
    [.112,-.007,0,colors.cream],[.116,-.011,0,colors.enamel],[h-.080,-.011,0,colors.enamel],
    [h-.063,-.002,.08,colors.orange],[h-.045,0,.2,colors.orange],[h-.021,-.008,.5,colors.enamel],
    [h-.006,-.021,.83,colors.enamel],[h,-.040,1,colors.enamel]];
  let last;
  for(const [y,inset,ny,color] of layers){
    const nr=Math.sqrt(1-ny*ny);
    const row=contour.map(({cx,nx,nz})=>vertex(b,cx+nx*(r+inset),y,nz*(r+inset),nx*nr,ny,nz*nr,color));
    if(last)for(let i=0;i<row.length;i++){
      const next=(i+1)%row.length;quad(b,last[next],last[i],row[i],row[next]);
    }
    last=row;
  }
  const hub=vertex(b,0,h,0,0,1,0,colors.enamel);
  for(let i=0;i<last.length;i++)b.indices.push(hub,last[(i+1)%last.length],last[i]);
  // Inset diagonal enamel bands. The little bars remain inside the physical capsule.
  const topR=r-.050,zone=m.half-.04,bands=Math.max(1,Math.floor(zone/.34));
  for(const sign of [-1,1]){
    for(let i=1;i<=bands;i++){
      const x=sign*(.15+(zone-.21)*(i-.35)/bands),tilt=.32*topR;
      const corners=[[x-.055-tilt,-topR],[x+.055-tilt,-topR],
        [x+.055+tilt,topR],[x-.055+tilt,topR]];
      const ids=corners.map(([a,z])=>vertex(b,a,h+.002,z,0,1,0,colors.cream));
      quad(b,ids[3],ids[2],ids[1],ids[0]);
      for(const side of [-1,1]){
        const z=side*(r-.009),end=x+side*tilt,base=end-.05;
        const flank=[[base-.055,.121],[base+.055,.121],[end+.055,h-.081],[end-.055,h-.081]]
          .map(([a,y])=>vertex(b,a,y,z,0,0,side,colors.cream));
        quad(b,...flank,side<0);
      }
    }
  }
  // A flush hex fastener sits inside the brass pivot collar.
  const cap=Math.min(r*.70,.145);
  function badge(outer,inner,sides,color,y){
    for(let j=0;j<sides;j++){
      const arc=[j,j,j+1,j+1],sizes=[outer,inner,inner,outer];
      const ids=arc.map((angle,k)=>{
        const a=TAU*angle/sides;
        return vertex(b,Math.cos(a)*cap*sizes[k],h+y,Math.sin(a)*cap*sizes[k],0,1,0,color);
      });
      quad(b,...ids);
    }
  }
  badge(1,.87,32,colors.deep,.005);
  badge(.87,.66,32,colors.brass,.005);
  badge(.66,0,32,colors.teal,.005);
  badge(.42,0,6,colors.cream,.006);
  return b;
}
function softFootprint(m){
  const positions=[],colors=[],indices=[],sides=40;
  const tint=new T.Color('#193e42');
  for(const [padding,alpha] of [[-.03,.24],[.025,.12],[.105,0]]){
    const r=m.r+padding;
    for(let i=0;i<sides;i++){
      const end=i<sides/2?1:-1,j=i%(sides/2);
      const a=(end===1?-.5:.5)*Math.PI+j*Math.PI/(sides/2-1);
      positions.push(end*m.half+r*Math.cos(a),.005,r*Math.sin(a));
      colors.push(tint.r,tint.g,tint.b,alpha);
    }
  }
  for(let k=0;k<2;k++)for(let i=0;i<sides;i++){
    const j=(i+1)%sides,a=k*sides;
    indices.push(a+i,a+j,a+sides+j,a+i,a+sides+j,a+sides+i);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,4));geo.setIndex(indices);
  return new T.Mesh(geo,new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
  }));
}
function buildMover(group,hole,m){
  const b=bumperModel(m),mesh=addMesh(group,b);
  const shade=softFootprint(m);mesh.add(shade);
  const shape=[mesh,shade].map(part=>{
    const position=part.geometry.getAttribute('position');
    position.setUsage(T.DynamicDrawUsage);
    part.frustumCulled=false;
    return {position,base:position.array.slice()};
  });
  const columns=[],byPosition=new Map();
  // A column shares one ground sample across all its paint and trim layers.
  for(const part of shape)for(let i=0;i<part.position.count;i++){
    const position=part.position;
    const x=position.getX(i),z=position.getZ(i),key=x+','+z;
    let column=byPosition.get(key);
    if(!column){column={x,z,vertices:[]};columns.push(column);byPosition.set(key,column);}
    column.vertices.push({i,part});
  }
  return time=>{
    const p=moverPose(m,time),c=Math.cos(p.angle),s=Math.sin(p.angle);
    mesh.position.set(p.x,0,p.z);mesh.rotation.y=-p.angle;
    for(const column of columns){
      const x=p.x+column.x*c-column.z*s,z=p.z+column.x*s+column.z*c;
      const y=surfaceAt(hole,x,z).height;
      for(const {i,part} of column.vertices)part.position.setY(i,part.base[3*i+1]+y);
    }
    for(const part of shape)part.position.needsUpdate=true;
  };
}

export function buildAdventureArt(hole){
  const group=new T.Group(),paint=batch(),trim=batch(),glass=batch();
  for(const ramp of hole.ramps||[])rampPaint(paint,hole,ramp);
  for(const tube of hole.tubes||[])tubeArt(trim,glass,tube);
  const movers=(hole.movers||[]).map(m=>{
    guidePaint(paint,hole,m);
    return buildMover(group,hole,m);
  });
  addMesh(group,paint,{side:T.DoubleSide,roughness:.76,metalness:0,polygonOffset:true,polygonOffsetFactor:-1});
  const metal=addMesh(group,trim,{roughness:.35,metalness:.24});
  if(metal)metal.castShadow=true;
  addMesh(group,glass,{roughness:.16,metalness:.05,transparent:true,opacity:.15,depthWrite:false});
  let previous;
  const update=time=>{
    if(time===previous)return;
    previous=time;
    for(const move of movers)move(time);
  };
  update(0);
  return {group,update};
}
