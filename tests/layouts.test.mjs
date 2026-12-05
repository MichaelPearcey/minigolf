import test from 'node:test';
import assert from 'node:assert/strict';
import {generateClassicCourse,generateCourse,HOLE_COUNT,rampLip,rampSurface,surfaceAt} from '../js/layouts.js';
import {newRound,RADIUS,STEP,step,strike} from '../js/course.js';

function distance2(x,z,a,b) {
  const dx=b[0]-a[0], dz=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
  return (x-a[0]-t*dx)**2+(z-a[1]-t*dz)**2;
}

function rampPoint(r,forward,side=0) {
  return [r.x+Math.sin(r.angle)*forward+Math.cos(r.angle)*side,
    r.z-Math.cos(r.angle)*forward+Math.sin(r.angle)*side];
}

// For an ordinary ground putt, treat every trick obstacle as permanently
// closed, including both tube mouths and every position of each paddle.
function obstructions(h) {
  const shapes=[...h.obstacles];
  for(const r of h.ramps)shapes.push({a:rampPoint(r,0),b:rampPoint(r,r.jumpGap?.end??r.length),r:r.width/2});
  for(const m of h.movers) {
    const p=[m.x,m.z], radius=m.mode==='spin'?m.half:Math.hypot(m.half,m.amplitude);
    shapes.push({a:p,b:p,r:radius+m.r});
  }
  for(const tube of h.tubes)for(let i=1;i<tube.points.length;i++) {
    const a=tube.points[i-1], b=tube.points[i];
    shapes.push({a:[a[0],a[2]],b:[b[0],b[2]],r:tube.radius+.10});
  }
  return shapes;
}

// Search with a ball-sized clearance. A four-way search deliberately cannot
// jump diagonally across a bumper corner in a narrow passage.
function hasRoute(h) {
  const spacing=.16, clearance=.163, clearance2=clearance**2;
  const xs=h.boundary.map(p=>p[0]), zs=h.boundary.map(p=>p[1]);
  const xmin=Math.min(...xs), zmin=Math.min(...zs);
  const cols=Math.ceil((Math.max(...xs)-xmin)/spacing)+3;
  const rows=Math.ceil((Math.max(...zs)-zmin)/spacing)+3;
  const cells=new Uint8Array(rows*cols);
  const edges=h.boundary.map((a,i)=>[a,h.boundary[(i+1)%h.boundary.length]]);
  const shapes=obstructions(h);
  for(let j=0;j<rows;j++) {
    const z=zmin+(j-1)*spacing;
    const near=edges.filter(([a,b])=>z>=Math.min(a[1],b[1])-clearance && z<=Math.max(a[1],b[1])+clearance);
    const nearShapes=shapes.filter(({a,b,r})=>z>=Math.min(a[1],b[1])-clearance-r && z<=Math.max(a[1],b[1])+clearance+r);
    const crossings=[];
    for(const [a,b] of near)if((a[1]>z)!==(b[1]>z))
      crossings.push(a[0]+(z-a[1])*(b[0]-a[0])/(b[1]-a[1]));
    crossings.sort((a,b)=>a-b);
    for(let i=1;i<cols-1;i++) {
      const x=xmin+(i-1)*spacing;
      if(crossings.length===0 || x<crossings[0] || x>=crossings[1])continue;
      if(near.some(([a,b])=>distance2(x,z,a,b)<clearance2))continue;
      if(nearShapes.some(o=>distance2(x,z,o.a,o.b)<(o.r+clearance)**2))continue;
      cells[j*cols+i]=1;
    }
  }
  function index([x,z]) {
    return (1+Math.round((z-zmin)/spacing))*cols+1+Math.round((x-xmin)/spacing);
  }
  const start=index(h.tee), end=index(h.cup);
  if(!cells[start] || !cells[end])return false;
  const queue=[start];
  cells[start]=0;
  for(let read=0;read<queue.length;read++) {
    const cell=queue[read];
    if(cell===end)return true;
    for(const neighbour of [cell-1,cell+1,cell-cols,cell+cols]) {
      if(!cells[neighbour])continue;
      cells[neighbour]=0; queue.push(neighbour);
    }
  }
  return false;
}

test('course seeds reproduce every detail and change all 18 geometries',()=>{
  const first=generateCourse(0x1eafcafe), same=generateCourse(0x1eafcafe);
  assert.deepEqual(first,same);
  assert.equal(first.length,HOLE_COUNT);
  assert.equal(new Set(first.map(h=>h.name)).size,18);
  assert.equal(new Set(first.map(h=>JSON.stringify(h.boundary))).size,18);
  const next=generateCourse(0x1eafcaff);
  first.forEach((h,i)=>assert.notDeepEqual(h.boundary,next[i].boundary));
  assert.deepEqual(first[0].obstacles,[]);
  assert.deepEqual(first[0].terrain,[]);
  assert.ok(first.some(h=>h.obstacles.length));
  assert.ok(first.some(h=>h.terrain.length));
});

test('seeded fairways have dry phase-independent bypasses, level pads and positive winding',()=>{
  const seeds=Array.from({length:64},(_,i)=>Math.imul(i,0x9e3779b9)>>>0);
  // These two seeds require wider lanes to accommodate their original feature pairs.
  for(const seed of [...seeds,3586021836,1547653054]) {
    for(const h of generateCourse(seed)) {
      const id=`${seed} · ${h.name}`;
      assert.ok(hasRoute(h),id);
      let area=0;
      for(let j=0;j<h.boundary.length;j++) {
        const a=h.boundary[j], b=h.boundary[(j+1)%h.boundary.length];
        area+=a[0]*b[1]-a[1]*b[0];
      }
      assert.ok(area>0,id);
      for(const [x,z] of [h.tee,h.cup])for(let k=0;k<12;k++) {
        const angle=k*Math.PI/6;
        assert.deepEqual(surfaceAt(h,x+Math.sin(angle),z+Math.cos(angle)),{height:0,dx:0,dz:0},id);
      }
      for(const offset of [-.23,.23]) {
        const x=h.tee[0]+offset, z=h.tee[1];
        assert.ok(h.boundary.every((a,j)=>distance2(x,z,a,h.boundary[(j+1)%h.boundary.length])>.38**2),id);
      }
      assert.ok(h.boundary.every((a,j)=>distance2(...h.cup,a,h.boundary[(j+1)%h.boundary.length])>.55**2),id);
    }
  }
});

test('the terrain derivatives agree with the rendered elevation',()=>{
  const e=.00001;
  let peak=0;
  for(const h of generateCourse(824321))for(let x=-7;x<7;x+=.43)for(let z=-16;z<16;z+=.39) {
    const {height,dx,dz}=surfaceAt(h,x,z);
    peak=Math.max(peak,height);
    assert.ok(height>=0 && height<4);
    assert.ok(Math.abs(dx-(surfaceAt(h,x+e,z).height-surfaceAt(h,x-e,z).height)/(2*e))<1e-6);
    assert.ok(Math.abs(dz-(surfaceAt(h,x,z+e).height-surfaceAt(h,x,z-e).height)/(2*e))<1e-6);
  }
  assert.ok(peak>1.25);
});

test('old saved rounds keep their original seeded hole names and pars',()=>{
  const old=generateClassicCourse(0x1eafcafe);
  assert.deepEqual(old.map(h=>[h.name,h.par]),[
    ['Palm Strand',2],['Lagoon Pocket',3],['Sandglass',3],['Foam Break',4],
    ['Turtle Run',4],['Coral Gate',3],['Moonlit Cove',3],['Pelican Bend',3],
    ['Castaway Key',3],['Starfish Bay',3],['Crescent Cove',4],['Tamarind Drift',3],
    ['Sunrise Strand',3],['Harbour Gate',3],['Lighthouse Key',3],['Seagrass Weave',4],
    ['Needle Cay',3],['Mangrove Bend',3]
  ]);
  const latest=generateCourse(0x1eafcafe);
  assert.deepEqual(latest.map(h=>h.name),old.map(h=>h.name));
  assert.deepEqual(latest[0],{...old[0],ramps:[],movers:[],tubes:[]});
});

test('each nine mixes all mechanisms and the back nine gains length and elevation',()=>{
  const gapSlots=new Set(), tubeSlots=new Set();
  for(let i=0;i<128;i++) {
    const course=generateCourse(Math.imul(i,0xa2b32c9d)>>>0);
    gapSlots.add(course.findIndex(h=>h.ramps.some(r=>r.jumpGap)));
    tubeSlots.add(course.findIndex(h=>h.tubes.length));
    for(const nine of [course.slice(0,9),course.slice(9)]) {
      const ramps=nine.flatMap(h=>h.ramps), modes=new Set(nine.flatMap(h=>h.movers.map(m=>m.mode)));
      assert.ok(ramps.some(r=>r.jumpGap) && ramps.some(r=>!r.jumpGap));
      assert.ok(nine.some(h=>h.tubes.length));
      assert.deepEqual(modes,new Set(['slide','spin']));
      assert.ok(nine.some(h=>h.ramps.length+h.tubes.length+h.movers.length>=2));
    }
    for(const h of course.slice(9)) {
      const length=h.tee[1]-h.cup[1];
      assert.ok(length>=20 && length<=32);
      assert.ok(h.par>=3 && h.par<=5);
    }
    assert.ok(course.slice(9).some(h=>h.terrain.some(p=>p.rise>=.85)));
    assert.ok(course.some(h=>h.par===3) && course.some(h=>h.par===5));
  }
  assert.ok(gapSlots.size>=7 && tubeSlots.size>=5);
});

test('curved tubes have level open mouths and a continuous downhill interior',()=>{
  for(let i=0;i<32;i++)for(const h of generateCourse(Math.imul(i,0x139ca583)>>>0))for(const tube of h.tubes) {
    const {points,radius}=tube, first=points[0], last=points.at(-1);
    assert.ok(radius>=.48 && radius<=.70);
    assert.ok(first[1]-last[1]>.25);
    assert.equal(first[1],points[1][1]);
    assert.equal(last[1],points.at(-2)[1]);
    for(const [x,y,z] of [first,last]) {
      const ground=surfaceAt(h,x,z);
      assert.ok(Math.abs(y-radius-ground.height)<1e-8);
      assert.ok(Math.hypot(ground.dx,ground.dz)<1e-8);
    }
    let length=0, bend=0;
    for(let j=1;j<points.length;j++) {
      const [x,y,z]=points[j], prev=points[j-1];
      const segment=Math.hypot(x-prev[0],y-prev[1],z-prev[2]);
      const grade=(prev[1]-y)/segment;
      assert.ok(segment>.22 && segment<=.241);
      assert.ok(grade>=-1e-9 && grade<.30);
      length+=segment;
      bend=Math.max(bend,distance2(x,z,[first[0],first[2]],[last[0],last[2]]));
      assert.ok(y-radius>=surfaceAt(h,x,z).height-1e-8);
    }
    assert.ok(length>=4 && bend>.35**2);
  }
});

test('water-jump pits and their landing zones have flat, clear turf',()=>{
  for(let i=0;i<48;i++)for(const h of generateCourse(Math.imul(i,0x69253aab)>>>0))for(const r of h.ramps) {
    if(!r.jumpGap)continue;
    assert.match(h.description,/Water jump/);
    const {start,end,width}=r.jumpGap;
    assert.ok(start>r.length && end-start>=.80 && end-start<=1.1 && width>.9);
    const other=obstructions({...h,ramps:h.ramps.filter(s=>s!==r)});
    for(let d=start;d<=end+.52;d+=.15)for(const side of [-width/2,0,width/2]) {
      const [x,z]=rampPoint(r,d,side);
      assert.deepEqual(surfaceAt(h,x,z),{height:0,dx:0,dz:0});
      assert.ok(other.every(o=>distance2(x,z,o.a,o.b)>(o.r+.15)**2));
      assert.ok(h.boundary.every((a,j)=>distance2(x,z,a,h.boundary[(j+1)%h.boundary.length])>.23**2));
    }
  }
});

test('a struck ball climbs generated ramps and clears their landing line in flight',()=>{
  for(let i=0;i<8;i++)for(const h of generateCourse(i*49871))for(const r of h.ramps) {
    const lip=rampLip(r);
    assert.ok(Math.abs(rampSurface(r,...rampPoint(r,lip)).height-r.rise)<1e-8);
    assert.equal(rampSurface(r,...rampPoint(r,lip,r.width*.6)).height,0);
    const state=newRound(1,i,[h]), ball=state.balls[0], [x,z]=rampPoint(r,-.55);
    Object.assign(ball,{x,y:surfaceAt(h,x,z).height+RADIUS,z});
    assert.ok(strike(state,0,{aim:r.angle,speed:8.5,face:0,path:0},h));
    let cleared=false;
    const landing=r.jumpGap?.end??r.length+.7;
    for(let k=0;k<480;k++) {
      step(state,h,STEP);
      const forward=(ball.x-r.x)*Math.sin(r.angle)-(ball.z-r.z)*Math.cos(r.angle);
      if(forward<landing)continue;
      cleared=!ball.grounded && ball.y-surfaceAt(h,ball.x,ball.z).height-RADIUS>.17;
      break;
    }
    assert.ok(cleared,`Jump on ${i}: ${h.name}`);
  }
});
