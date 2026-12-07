import * as T from '../vendor/three.module.js';
import {surfaceAt} from './layouts.js?v=5';

const TAU=Math.PI*2;
const ink='#183842', petrol='#216166', brass='#eba951', ivory='#fff1c7';
const sea='#13acae', mint='#83f3d6', coral='#ef5458', berry='#bb3158';
const v=(x,y,z)=>new T.Vector3(x,y,z);

// All fixed details of one prop share a draw, including the carved and painted marks.
class Model {
  constructor(){this.position=[];this.normal=[];this.color=[];this.index=[];}
  add(geometry,tint){
    const {position,normal}=geometry.attributes,first=this.position.length/3,color=new T.Color(tint);
    for(let i=0;i<position.count;i++){
      this.position.push(position.getX(i),position.getY(i),position.getZ(i));
      this.normal.push(normal.getX(i),normal.getY(i),normal.getZ(i));
      this.color.push(color.r,color.g,color.b);
    }
    const indices=geometry.index?.array;
    for(let i=0;i<(indices?.length??position.count);i++)this.index.push(first+(indices?indices[i]:i));
    geometry.dispose();
  }
  mesh(parent,settings={}){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.position,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(this.normal,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.color,3));
    g.setIndex(this.index);
    const m=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.45,metalness:.17,...settings}));
    m.castShadow=m.receiveShadow=true;parent.add(m);return m;
  }
}

// Revolved profiles are in units of collision radius and obstacle height.
function profile(model,points,tint){
  model.add(new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),72),tint);
}
function top(model,r,y,tint,sides=72,x=0,z=0){
  model.add(new T.CircleGeometry(r,sides).rotateX(-Math.PI/2).translate(x,y,z),tint);
}
function torus(model,r,t,y,tint){
  model.add(new T.TorusGeometry(r,t,10,72).rotateX(-Math.PI/2).translate(0,y,0),tint);
}
function stamp(model,points,y,color){
  const shape=new T.Shape(points.map(([x,z])=>new T.Vector2(x,-z)));
  model.add(new T.ShapeGeometry(shape).rotateX(-Math.PI/2).translate(0,y,0),color);
}
function cord(model,points,radius,tint,round=false){
  const curve=new T.CatmullRomCurve3(points,round);
  model.add(new T.TubeGeometry(curve,Math.max(points.length,12),radius,7,round),tint);
}
// A glyph inset into the curved face of a cylinder, in azimuth and height coordinates.
function sideTile(model,center,r,points,color){
  const shape=new T.Shape(points.map(([u,y])=>new T.Vector2(u,y)));
  const flat=new T.ShapeGeometry(shape),coords=flat.attributes.position,indices=flat.index.array;
  const position=[],normal=[];
  function triangle(a,b,c){
    const ab=Math.abs(a.x-b.x),bc=Math.abs(b.x-c.x),ca=Math.abs(c.x-a.x);
    if(Math.max(ab,bc,ca)>.12){
      if(bc>ab&&bc>=ca)[a,b,c]=[b,c,a];else if(ca>ab)[a,b,c]=[c,a,b];
      const middle=a.clone().lerp(b,.5);
      triangle(a,middle,c);triangle(middle,b,c);return;
    }
    for(const point of [a,b,c]){
      const angle=center+point.x,x=Math.sin(angle),z=Math.cos(angle);
      position.push(x*r,point.y,z*r);normal.push(x,0,z);
    }
  }
  const point=i=>new T.Vector2(coords.getX(i),coords.getY(i));
  for(let i=0;i<indices.length;i+=3)triangle(point(indices[i]),point(indices[i+1]),point(indices[i+2]));
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(position,3));g.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  flat.dispose();
  model.add(g,color);
}
function carvedTile(model,angle,outline,faceColor){
  const points=outline.slice();
  const winding=points.reduce((sum,[x,y],i)=>{
    const [nx,ny]=points[(i+1)%points.length];return sum+x*ny-nx*y;
  },0);
  if(winding<0)points.reverse();
  const center=points.reduce((s,p)=>[s[0]+p[0]/points.length,s[1]+p[1]/points.length],[0,0]);
  const inset=points.map(([u,y])=>[center[0]+.85*(u-center[0]),center[1]+.84*(y-center[1])]);
  const walls=[];
  const xyz=([u,y],r)=>[r*Math.sin(angle+u),y,r*Math.cos(angle+u)];
  for(let i=0;i<points.length;i++){
    const j=(i+1)%points.length;
    const a=xyz(points[i],.964),b=xyz(points[j],.964),c=xyz(inset[j],1.002),d=xyz(inset[i],1.002);
    walls.push(...a,...b,...c,...a,...c,...d);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(walls,3));g.computeVertexNormals();
  model.add(g,'#967447');sideTile(model,angle,1.002,inset,faceColor);
}
function fixture(parent,hole,x,z,r,height,angle=0){
  const group=new T.Group();group.position.set(x,surfaceAt(hole,x,z).height,z);
  group.rotation.y=-angle;group.scale.set(r,height,r);parent.add(group);return group;
}
function seat(mesh,group,hole){
  // Painterly bands continue down the ground on both the uphill and downhill sides.
  const p=mesh.geometry.attributes.position,base=group.position,s=group.scale;
  const c=Math.cos(group.rotation.y),sn=Math.sin(group.rotation.y);
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)*s.x,z=p.getZ(i)*s.z;
    const y=surfaceAt(hole,base.x+x*c+z*sn,base.z+z*c-x*sn).height-base.y;
    p.setY(i,p.getY(i)+y/s.y);
  }
}
function boltCircle(model,count,r,y,tint){
  for(let i=0;i<count;i++){
    const a=TAU*(i+.5)/count;
    top(model,.038,y,tint,6,r*Math.sin(a),r*Math.cos(a));
  }
}
function instances(parent,geometry,material,count){
  const mesh=new T.InstancedMesh(geometry,material,count);
  mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  // The world's per-hole geometry disposal also releases the instance GPU buffers.
  geometry.addEventListener('dispose',()=>mesh.dispose());
  parent.add(mesh);return mesh;
}

function pinballDrum(parent,hole,o){
  const [x,z]=o.a,group=fixture(parent,hole,x,z,o.r,o.height),body=new Model();
  profile(body,[[.88,0],[.96,.02],[.99,.055],[.99,.15],[.96,.19],[.90,.21]],ink);
  profile(body,[[.88,.17],[.93,.20],[.94,.22],[.94,.44],[.90,.46]],petrol);
  for(const y of [.24,.36])torus(body,.934,.017,y,brass);
  profile(body,[[.90,.40],[.96,.44],[.994,.49],[1,.53],[1,.73],[.98,.77],[.92,.81]],berry);
  for(const y of [.51,.715])torus(body,.987,.014,y,coral);
  for(let i=0;i<14;i++){
    const a=TAU*i/14;
    sideTile(body,a,1.004,[[-.056,.565],[.007,.565],[.061,.668],[-.002,.668]],ivory);
  }
  seat(body.mesh(group),group,hole);
  const cap=new Model();
  profile(cap,[[.89,.72],[.95,.755],[.969,.80],[.957,.84],[.87,.88]],coral);
  profile(cap,[[.87,.875],[.866,.893],[.78,.909],[.75,.912]],ivory);
  profile(cap,[[.76,.906],[.74,.925],[.69,.95],[.57,.978],[.48,.985]],'#ffad46');
  top(cap,.48,.985,'#ffad46');
  stamp(cap,[[-.08,-.40],[.30,-.40],[.09,-.075],[.28,-.075],[-.20,.40],[-.10,.09],[-.28,.09]],.999,berry);
  boltCircle(cap,8,.818,.905,ink);
  const piston=cap.mesh(group);seat(piston,group,hole);piston.castShadow=false;
  let lastHit=-10,wasTouching=false;
  return (time,balls)=>{
    const touching=balls.some(b=>b&&!b.done&&b.phase==='moving'&&
      Math.hypot(b.x-x,b.z-z)<o.r+.24&&b.y<group.position.y+o.height+.18);
    if(touching&&!wasTouching)lastHit=time;
    wasTouching=touching;
    const age=time-lastHit,flash=age>=0?Math.exp(-10*age):0;
    piston.position.y=-.15*flash;
    piston.material.emissive.setRGB(.78*flash,.22*flash,.035*flash);
  };
}

function mooringPost(parent,hole,o){
  const group=fixture(parent,hole,...o.a,o.r,o.height),b=new Model();
  profile(b,[[.87,0],[.96,.018],[1,.048],[1,.14],[.98,.19],[.86,.22]],'#174757');
  profile(b,[[.86,.20],[.81,.24],[.75,.30],[.74,.55],[.81,.66],[.87,.69]],'#227578');
  torus(b,.971,.018,.12,brass);
  // Three contrasting strands follow a single hawser wound twice around the casting.
  const turns=2.20,points=Array.from({length:163},(_,i)=>{
    const t=i/162,a=TAU*turns*t;
    return v(.811*Math.cos(a),.255+.37*t,.811*Math.sin(a));
  });
  cord(b,points,.091,'#dab16d');
  for(let strand=0;strand<3;strand++){
    const line=points.map((p,i)=>{
      const a=TAU*turns*i/162,twist=13*a+strand*TAU/3;
      return v(p.x+.080*Math.cos(twist)*Math.cos(a),p.y+.064*Math.sin(twist),p.z+.080*Math.cos(twist)*Math.sin(a));
    });
    cord(b,line,.020,strand===2?'#a97638':'#ffe6b0');
  }
  profile(b,[[.81,.60],[.86,.66],[.94,.69],[.986,.74],[1,.82],[.98,.88],[.91,.925],[.75,.96],[.63,.967]],'#194e5d');
  torus(b,.988,.015,.81,brass);
  profile(b,[[.63,.967],[.61,.979],[.55,.987]],brass);top(b,.55,.987,'#24666b');
  // Cast anchor on the cap, readable from a putting stance.
  top(b,.105,.992,ivory,28,0,-.265);top(b,.052,.994,'#24666b',20,0,-.265);
  stamp(b,[[-.047,-.205],[.047,-.205],[.047,-.10],[.17,-.1],[.17,-.03],[.047,-.03],[.047,.226],[-.047,.226],[-.047,-.03],[-.17,-.03],[-.17,-.1],[-.047,-.1]],.993,ivory);
  stamp(b,[[0,.28],[-.20,.20],[-.32,.04],[-.315,-.065],[-.18,.005],[-.235,.044],[-.15,.134],[0,.185],[.15,.134],[.235,.044],[.18,.005],[.315,-.065],[.32,.04],[.20,.20]],.994,ivory);
  seat(b.mesh(group),group,hole);
}

function idol(parent,hole,o){
  const group=fixture(parent,hole,...o.a,o.r,o.height),b=new Model();
  const stone='#25776f',shadow='#174d51',sand='#e4b76e',ochre='#b58246';
  profile(b,[[.86,0],[.97,.025],[1,.06],[1,.115],[.94,.15],[.885,.17]],shadow);
  profile(b,[[.885,.16],[.94,.18],[.96,.195],[.96,.265],[.91,.285]],ochre);
  profile(b,[[.91,.275],[.94,.295],[.962,.325],[.962,.745],[.94,.765]],stone);
  for(let i=0;i<3;i++){
    const a=TAU*i/3;
    // Stepped brow, inset eyes, nose ridge and notched jaw on three faces.
    for(const sign of [-1,1]){
      const mirror=points=>points.map(([u,y])=>[sign*u,y]);
      carvedTile(b,a,mirror([[.06,.61],[.12,.72],[.60,.74],[.66,.675],[.23,.644],[.18,.595]]),sand);
      sideTile(b,a,.983,mirror([[.16,.565],[.23,.615],[.52,.639],[.43,.566],[.23,.546]]),shadow);
      sideTile(b,a,.997,mirror([[.235,.578],[.26,.602],[.367,.603],[.323,.575]]),ivory);
    }
    carvedTile(b,a,[[-.06,.605],[.055,.605],[.13,.48],[.074,.45],[-.124,.45]],ochre);
    sideTile(b,a,.988,[[-.4,.42],[-.22,.435],[0,.411],[.22,.435],[.4,.42],[.30,.34],[0,.357],[-.30,.34]],shadow);
    for(const u of [-.19,0,.19])sideTile(b,a,.996,[[u-.054,.413],[u+.054,.413],[u+.04,.368],[u-.04,.37]],sand);
  }
  profile(b,[[.93,.74],[.989,.766],[1,.792],[1,.854],[.966,.87]],ochre);
  for(let i=0;i<15;i++)sideTile(b,i*TAU/15,1.004,[[-.09,.785],[0,.84],[.09,.785]],ivory);
  profile(b,[[.95,.855],[.965,.88],[.94,.915],[.88,.939],[.80,.952]],stone);
  profile(b,[[.8,.952],[.78,.967],[.71,.976]],sand);
  top(b,.71,.976,shadow);
  // Sun carving in the crown. The relief finishes at the collision top.
  const sun=[];
  for(let i=0;i<20;i++){
    const a=TAU*i/20,r=i%2?.35:.58;
    sun.push([r*Math.cos(a),r*Math.sin(a)]);
  }
  stamp(b,sun,.985,ochre);top(b,.267,.991,ivory);top(b,.198,.994,stone);
  stamp(b,[[-.10,.065],[0,-.135],[.105,.065]],.998,sand);
  seat(b.mesh(group,{roughness:.75,metalness:.05}),group,hole);
}

function vent(parent,hole,d){
  const g=fixture(parent,hole,d.x,d.z,d.r,d.r),b=new Model();
  profile(b,[[.91,-.025],[.98,.002],[1,.033],[.985,.058],[.91,.074],[.81,.078]],'#806343');
  profile(b,[[.81,.078],[.8,.083],[.75,.083],[.73,.073]],'#f1c075');
  profile(b,[[.73,.07],[.68,.063],[.56,.037],[.51,.023]],'#166f78');
  top(b,.515,.024,'#17b7bc');torus(b,.46,.015,.032,mint);
  for(let i=0;i<12;i++){
    const a=TAU*i/12;
    top(b,.045,.078,'#413f3b',16,.911*Math.cos(a),.911*Math.sin(a));
    top(b,.025,.08,'#ffc365',6,.911*Math.cos(a),.911*Math.sin(a));
  }
  seat(b.mesh(g),g,hole);
  const water=new Model();
  const jet=new T.LatheGeometry([[.15,.03],[.16,.09],[.135,.22],[.105,.32],[.061,.48],
    [.079,.61],[.052,.72],[.044,.87],[.008,.99]].map(([r,y])=>new T.Vector2(r,y)),32);
  const flow=jet.attributes.position;
  for(let i=0;i<flow.count;i++){
    const x=flow.getX(i),y=flow.getY(i),z=flow.getZ(i),a=Math.atan2(z,x);
    const wave=1+.13*Math.sin(3*a+9*y);
    flow.setXYZ(i,x*wave+.064*y*y,y,z*wave);
  }
  jet.computeVertexNormals();water.add(jet,'#80e9dc');
  for(let i=0;i<7;i++){
    const a=TAU*i/7,r=.18+.075*Math.cos(3*a),h=.50+.18*Math.sin(2*a);
    const points=[v(.42*Math.cos(a),.04,.42*Math.sin(a)),v(r*Math.cos(a),.17,r*Math.sin(a)),
      v(r*.63*Math.cos(a),h*.82,r*.63*Math.sin(a)),v((r+.06)*Math.cos(a),h,(r+.06)*Math.sin(a))];
    cord(water,points,.047,i%3?sea:mint);
  }
  const jets=water.mesh(g,{roughness:.16,metalness:.08,transparent:true,opacity:.75,depthWrite:false});
  jets.castShadow=false;
  const count=19,drops=instances(g,new T.SphereGeometry(1,14,10),
    new T.MeshStandardMaterial({roughness:.18,metalness:.04,transparent:true,opacity:.68,depthWrite:false}),count);
  for(let i=0;i<count;i++)drops.setColorAt(i,new T.Color(i%3===0?'#c9fff2':i%3===1?'#90eadf':'#45cacf'));
  const drop=new T.Object3D();
  return time=>{
    jets.scale.y=.88+.17*Math.sin(time*4.1);
    for(let i=0;i<count;i++){
      const t=(time*(.72+(i%4)*.085)+i*.618034)%1,a=i*2.39996;
      const reach=.16+.55*t,alt=.22+(2.4+(i%5)*.33)*t*(1-t);
      drop.position.set(reach*Math.cos(a),alt,reach*Math.sin(a));
      const size=(.037+.018*(i%4))*(.15+.85*Math.sin(Math.PI*t));
      drop.scale.set(size,size*(1.35-.38*t),size);drop.updateMatrix();drops.setMatrixAt(i,drop.matrix);
    }
    drops.instanceMatrix.needsUpdate=true;
  };
}

// Belt motion is painted in metre-based UVs so the chevrons and rubber treads
// move at the same rate on long and short conveyors.
function belt(parent,hole,d){
  const s=Math.sin(d.angle),c=Math.cos(d.angle),rows=Math.ceil(d.length/.12),cols=12;
  const position=[],normal=[],uv=[],index=[];
  for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
    const along=d.length*(i/rows-.5),alongEnd=d.length/2-Math.abs(along),corner=.14;
    const half=d.width/2-corner+Math.sqrt(Math.max(0,corner*corner-Math.max(0,corner-alongEnd)**2));
    const across=(2*j/cols-1)*half,x=d.x+across*c+along*s,z=d.z+across*s-along*c;
    const p=surfaceAt(hole,x,z),n=Math.hypot(1,p.dx,p.dz);
    position.push(x,p.height+.014,z);normal.push(-p.dx/n,1/n,-p.dz/n);uv.push(j/cols,along);
    if(i<rows&&j<cols){const k=i*(cols+1)+j;index.push(k,k+1,k+cols+2,k,k+cols+2,k+cols+1);}
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(position,3));geo.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(index);
  const material=new T.MeshStandardMaterial({roughness:.73,metalness:.08}),clock={value:0};
  material.onBeforeCompile=shader=>{
    shader.uniforms.travel=clock;
    shader.vertexShader='varying vec2 beltCoord;\n'+shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\nbeltCoord=uv;');
    shader.fragmentShader='varying vec2 beltCoord; uniform float travel;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float edge=min(beltCoord.x,1.-beltCoord.x);
      float lane=abs(beltCoord.x-.5);
      float y=beltCoord.y-travel;
      float aa=max(.011,fwidth(y/.16));
      float tread=1.-smoothstep(.036-aa,.036+aa,abs(fract(y/.16)-.5));
      vec3 paint=mix(vec3(.026,.17,.168),vec3(.012,.083,.092),tread);
      float chevron=abs(fract((y+lane*.76)/.76)-.5);
      float arrow=(1.-smoothstep(.074,.089,chevron))*(1.-smoothstep(.278,.286,lane));
      paint=mix(paint,vec3(.78,.89,.50),arrow);
      if(edge<.083)paint=vec3(.018,.069,.075);
      if(edge<.058)paint=mix(vec3(.94,.53,.10),vec3(.12,.25,.24),
        smoothstep(.60,.63,fract(beltCoord.y/.32+beltCoord.x*6.)));
      if(edge<.019)paint=vec3(.018,.105,.116);
      diffuseColor.rgb*=paint;`);
  };
  const mesh=new T.Mesh(geo,material);mesh.receiveShadow=true;parent.add(mesh);
  return time=>{clock.value=time%10000*.95;};
}

function portal(parent,hole,d){
  const pair=String(d.pair??0);
  let hash=0;for(const char of pair)hash=(Math.imul(hash,31)+char.charCodeAt(0))>>>0;
  const [tint,glow]=[['#8855d9','#e6a9ff'],['#158fbc','#8feeff'],['#e15880','#ffb3ce']][hash%3];
  const g=fixture(parent,hole,d.x,d.z,d.r,d.r,d.angle),b=new Model();
  profile(b,[[.92,-.018],[.985,.003],[1,.027],[.963,.043],[.876,.045],[.84,.027]],tint);
  top(b,.85,.018,'#306173');torus(b,.69,.016,.024,glow);
  stamp(b,[[-.30,.13],[0,-.16],[.30,.13],[.30,.25],[0,-.032],[-.30,.25]],.032,glow);
  seat(b.mesh(g),g,hole);
  // The physical aperture is centered one radius above the turf. Its lower
  // threshold stays open between the two feet for a rolling entrance.
  const arch=new Model(),cy=1,R=1-.04/d.r+.096,from=-1.24,span=Math.PI-2*from;
  function archSegment(target,start,arc,r,t,color,z=0){
    const geo=new T.TorusGeometry(r,t,12,Math.max(7,Math.ceil(66*arc/TAU)),arc);
    target.add(geo.rotateZ(start).translate(0,cy,z),color);
  }
  archSegment(arch,from,span,R,.094,ink);
  for(let i=0;i<12;i++){
    const a=from+span*i/12;
    archSegment(arch,a+.017,span/12-.034,R,.103,tint);
    for(const side of [-1,1]){
      archSegment(arch,a+.032,span/12-.064,R,.029,glow,.082*side);
    }
  }
  for(const side of [-1,1]){
    const foot=side*R*Math.cos(from);
    arch.add(new T.SphereGeometry(1,28,14).scale(.14,.083,.17).translate(foot,.057,0),brass);
    arch.add(new T.SphereGeometry(1,24,12).scale(.085,.055,.098).translate(foot,.115,0),ink);
  }
  arch.mesh(g);
  // Orbiting points follow the open arch. They fade at the feet.
  const sparks=instances(g,new T.SphereGeometry(1,12,8),
    new T.MeshBasicMaterial({color:glow}),8);
  const dot=new T.Object3D();
  return time=>{
    for(let i=0;i<8;i++){
      const t=(i/8+time*.28)%1,a=from+span*t,r=.82;
      dot.position.set(r*Math.cos(a),cy+r*Math.sin(a),.077*Math.sin(4*a+time));
      dot.scale.setScalar(.042*Math.sin(Math.PI*t));dot.updateMatrix();sparks.setMatrixAt(i,dot.matrix);
    }
    sparks.instanceMatrix.needsUpdate=true;
  };
}

export function buildExpeditionArt(hole){
  const group=new T.Group(),animated=[];
  for(const o of hole.obstacles||[]){
    if(o.kind==='drum')animated.push(pinballDrum(group,hole,o));
    if(o.kind==='bollard')mooringPost(group,hole,o);
    if(o.kind==='totem')idol(group,hole,o);
  }
  for(const d of hole.devices||[]){
    if(d.kind==='geyser')animated.push(vent(group,hole,d));
    if(d.kind==='belt')animated.push(belt(group,hole,d));
    if(d.kind==='portal')animated.push(portal(group,hole,d));
  }
  const update=(time,balls=[])=>{for(const animate of animated)animate(time,balls);};
  update(0);
  return {group,update};
}
