import test from 'node:test';
import assert from 'node:assert/strict';
import {generateClassicCourse,generateAdventureCourse,generateExpeditionCourse,
  HOLE_COUNT,rampLip,rampSurface,surfaceAt} from '../js/layouts.js';
import {newRound,RADIUS,STEP,step,strike} from '../js/course.js';
import {deckRings,channelAt} from '../js/hazards.js';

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
    const p=[m.x,m.z];
    let radius=m.half;
    if(m.mode==='slide')radius=Math.hypot(m.half,m.amplitude);
    if(m.mode==='orbit')radius=m.half+m.amplitude;
    shapes.push({a:p,b:p,r:radius+m.r});
  }
  for(const tube of h.tubes)for(let i=1;i<tube.points.length;i++) {
    const a=tube.points[i-1], b=tube.points[i];
    shapes.push({a:[a[0],a[2]],b:[b[0],b[2]],r:tube.radius+.10});
  }
  for(const d of h.devices??[]) {
    const dx=d.kind==='belt'?Math.sin(d.angle)*d.length/2:0;
    const dz=d.kind==='belt'?-Math.cos(d.angle)*d.length/2:0;
    shapes.push({a:[d.x-dx,d.z-dz],b:[d.x+dx,d.z+dz],r:d.r});
  }
  return shapes;
}

// Search with a ball-sized clearance. A four-way search deliberately cannot
// jump diagonally across a bumper corner in a narrow passage.
function hasRoute(h,spacing=.16) {
  const clearance=.163, clearance2=clearance**2;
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
  const first=generateAdventureCourse(0x1eafcafe), same=generateAdventureCourse(0x1eafcafe);
  assert.deepEqual(first,same);
  assert.equal(first.length,HOLE_COUNT);
  assert.equal(new Set(first.map(h=>h.name)).size,18);
  assert.equal(new Set(first.map(h=>JSON.stringify(h.boundary))).size,18);
  const next=generateAdventureCourse(0x1eafcaff);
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
    for(const h of generateAdventureCourse(seed)) {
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
  for(const h of generateAdventureCourse(824321))for(let x=-7;x<7;x+=.43)for(let z=-16;z<16;z+=.39) {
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
  const latest=generateAdventureCourse(0x1eafcafe);
  assert.deepEqual(latest.map(h=>h.par),[2,3,3,4,4,4,4,4,4,5,4,5,4,5,4,5,5,5]);
  assert.deepEqual(latest.map(h=>h.name),old.map(h=>h.name));
  assert.deepEqual(latest[0],{...old[0],ramps:[],movers:[],tubes:[]});
});

test('each nine mixes all mechanisms and the back nine gains length and elevation',()=>{
  const gapSlots=new Set(), tubeSlots=new Set();
  for(let i=0;i<128;i++) {
    const course=generateAdventureCourse(Math.imul(i,0xa2b32c9d)>>>0);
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
  for(let i=0;i<32;i++)for(const h of generateAdventureCourse(Math.imul(i,0x139ca583)>>>0))for(const tube of h.tubes) {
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
  for(let i=0;i<48;i++)for(const h of generateAdventureCourse(Math.imul(i,0x69253aab)>>>0))for(const r of h.ramps) {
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
  for(let i=0;i<8;i++)for(const h of generateAdventureCourse(i*49871))for(const r of h.ramps) {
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

test('expedition rounds have a progressive seeded itinerary with every stunt in each nine',()=>{
  const first=generateExpeditionCourse(42), different=generateExpeditionCourse(43);
  assert.deepEqual(first,generateExpeditionCourse(42));
  first.forEach((h,i)=>assert.notDeepEqual(h.boundary,different[i].boundary));
  for(let i=0;i<96;i++) {
    const seed=Math.imul(i,0x85ac312d)>>>0, course=generateExpeditionCourse(seed), opening=course[0];
    assert.equal(course.length,18);
    assert.equal(new Set(course.map(h=>h.name)).size,18);
    assert.deepEqual(opening.boundary,generateClassicCourse(seed,1)[0].boundary);
    assert.ok(!opening.devices.length && !opening.movers.length && !opening.crossings.length);
    assert.equal(course[1].crossings.length,1);
    assert.ok(course.filter(h=>h.crossings.length).length>=10);
    assert.ok(course.filter(h=>h.crossings.length===2).length>=3);
    for(const nine of [course.slice(0,9),course.slice(9)]) {
      assert.deepEqual(new Set(nine.map(h=>h.theme)),new Set(['harbor','ruins','volcano']));
      assert.deepEqual(new Set(nine.flatMap(h=>h.movers.map(m=>m.mode))),new Set(['spin','slide','swing','orbit']));
      assert.deepEqual(new Set(nine.flatMap(h=>h.devices.map(d=>d.kind))),new Set(['belt','geyser','portal']));
      assert.ok(nine.some(h=>h.tubes.length));
      assert.ok(nine.some(h=>h.ramps.some(r=>r.jumpGap)));
      assert.ok(nine.some(h=>h.ramps.some((r,j)=>j>=h.crossings.length && !r.jumpGap)));
    }
    for(const h of course.slice(1)) {
      const id=`${seed} ${h.name}`, length=h.tee[1]-h.cup[1];
      assert.ok(length>=30 && length<=65,id);
      assert.ok(h.par>=3 && h.par<=7,id);
      assert.ok(h.obstacles.length>=5 && h.movers.length && h.devices.length,id);
      for(const kind of ['drum','bollard','totem']) {
        const post=h.obstacles.find(o=>o.kind===kind);
        assert.ok(post,id);assert.deepEqual(post.a,post.b,id);
      }
      for(const d of h.devices.filter(d=>d.kind==='portal')) {
        const exits=h.devices.filter(e=>e!==d && e.pair===d.pair && e.kind==='portal');
        assert.equal(exits.length,1,id);
        const terrace=z=>h.crossings.filter(c=>z<=c.farZ).length;
        assert.equal(terrace(exits[0].z),terrace(d.z),id);
        assert.ok(Math.hypot(d.x-exits[0].x,d.z-exits[0].z)>=5.29,id);
      }
      for(const tube of h.tubes)for(const p of [tube.points[0],tube.points.at(-1)])
        assert.ok(Math.abs(p[1]-tube.radius-surfaceAt(h,p[0],p[2]).height)<1e-7,id);
    }
  }
});

test('each terrace has an independent ground route from its landing to the next stage or cup',()=>{
  for(let i=0;i<20;i++)for(const h of generateExpeditionCourse(Math.imul(i,0x75c31b19)>>>0)) {
    const rings=deckRings(h);
    assert.equal(rings.length,h.crossings.length+1);
    const dry={...h,ramps:h.ramps.filter((r,j)=>!h.crossings.some(c=>c.rampIndex===j))};
    for(let j=0;j<rings.length;j++) {
      const tee=j?h.crossings[j-1].landing:h.tee;
      const cup=j<h.crossings.length?h.crossings[j].staging:h.cup;
      assert.ok(hasRoute({...dry,boundary:rings[j],tee,cup},.28),`${i} ${h.name} deck ${j}`);
    }
    let level=0;
    for(const c of h.crossings) {
      const r=h.ramps[c.rampIndex], others=obstructions({...h,ramps:h.ramps.filter(other=>other!==r)});
      assert.ok(c.nearZ-c.farZ>=1.1 && c.nearZ-c.farZ<=2.1);
      assert.ok(c.rise>=.5 && c.rise<=1.35);
      assert.equal(r.angle,0);
      assert.ok(Math.abs(r.z-rampLip(r)-c.nearZ)<1e-9);
      assert.ok(c.staging[1]-r.z>=1.25);
      for(const [x,z] of [c.staging,[r.x,r.z],c.landing]) {
        const expected=z<=c.farZ?level+c.rise:level;
        assert.deepEqual(surfaceAt(h,x,z),{height:expected,dx:0,dz:0});
      }
      for(let z=c.staging[1]+.2;z>=c.farZ-4.5;z-=.54)for(const offset of [-.96,0,.96]) {
        const x=r.x+offset;
        assert.ok(others.every(o=>distance2(x,z,o.a,o.b)>(o.r+.17)**2));
        assert.ok(h.boundary.every((a,k)=>distance2(x,z,a,h.boundary[(k+1)%h.boundary.length])>.4**2));
      }
      assert.equal(channelAt(h,(c.farZ+c.nearZ)/2),c);
      level+=c.rise;
    }
    for(const [x,z] of [h.tee,h.cup])for(const [dx,dz] of [[0,1],[0,-1],[1,0],[-1,0]]) {
      assert.deepEqual(surfaceAt(h,x+dx,z+dz),{height:z===h.tee[1]?0:level,dx:0,dz:0});
    }
  }
});

function tryCrossing(h,c,point,aim,speed) {
  const s=newRound(1,0,[h]), b=s.balls[0], [x,z]=point;
  Object.assign(b,{x,z,y:surfaceAt(h,x,z).height+RADIUS});
  assert.ok(strike(s,0,{aim,speed,face:0,path:0},h));
  let airborne=false;
  for(let k=0;k<1300 && b.phase==='moving';k++) {
    step(s,h);
    if(b.z<c.nearZ && b.z>c.farZ && !b.grounded)airborne=true;
    if(b.z<c.farZ-.28 && b.grounded)return {landed:true,airborne,b};
  }
  return {landed:false,airborne,b};
}

test('physical shots land on every raised deck over a power window, and short putts fail',()=>{
  for(let i=0;i<16;i++)for(const h of generateExpeditionCourse(i*927731))for(const c of h.crossings) {
    for(const [speed,aim,offset] of [[8.65,.022,.15],[9.30,-.027,-.2]]) {
      const point=[c.staging[0]+offset,c.staging[1]], result=tryCrossing(h,c,point,aim,speed);
      assert.ok(result.landed && result.airborne,`${i} ${h.name} with ${speed} m/s`);
    }
    assert.equal(tryCrossing(h,c,c.staging,0,6).landed,false);
    const r=h.ramps[c.rampIndex], edge=[r.x+r.width*.5+.45,c.nearZ+.67];
    const weak=tryCrossing(h,c,edge,0,2.5);
    assert.equal(weak.landed,false);
    assert.equal(weak.b.recovered,'water');
    assert.deepEqual([weak.b.x,weak.b.z],edge);
  }
});
