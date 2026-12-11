import test from 'node:test';
import assert from 'node:assert/strict';
import {generateCourse,generateExpeditionCourse,rampLip,surfaceAt} from '../js/layouts.js';
import {newRound,nextHole,step,strike,RADIUS,STROKE_LIMIT} from '../js/course.js';
import {cupHeight,platformFootprint,playableSurface,ringContact} from '../js/platforms.js';

test('seeded designs retain distinct gates, alternate routes and double platform transfers',()=>{
  assert.deepEqual(generateCourse(42),generateCourse(42));
  const first=generateCourse(42),next=generateCourse(43);
  for(const h of first.slice(1))assert.notDeepEqual(h.boundary,next.find(k=>k.name===h.name).boundary);
  const old=generateExpeditionCourse(42);
  assert.equal(old[1].name,'Tideglass Dock');
  assert.equal(old[1].crossings.length,1);
  for(let i=0;i<80;i++){
    const course=generateCourse(Math.imul(i,0x57489b)>>>0);
    assert.equal(course.length,18);
    assert.equal(new Set(course.map(h=>h.name)).size,18);
    assert.equal(course[0].par,2);
    assert.ok(course[0].obstacles.length===0 && course[0].platforms.length===0);
    assert.ok(course.filter(h=>h.routes.length>1).length>=10);
    assert.ok(course.filter(h=>h.platforms.length===2).length>=3);
    assert.deepEqual(new Set(course.flatMap(h=>h.obstacles.map(o=>o.kind))),new Set(['stone','bollard','totem','drum']));
    const gate=course[1], wall=gate.obstacles[0], z=(wall.a[1]+wall.b[1])/2;
    const t=(z-gate.tee[1])/(gate.cup[1]-gate.tee[1]);
    const directX=gate.tee[0]+(gate.cup[0]-gate.tee[0])*t;
    assert.ok(directX>Math.min(wall.a[0],wall.b[0]) && directX<Math.max(wall.a[0],wall.b[0]));
    assert.ok(Math.abs(gate.route.find(n=>n.kind==='gate').x-directX)>1.25);
    for(const h of course.slice(1)){
      assert.ok(h.terrain.length>0);
      assert.ok(h.obstacles.every(o=>['gate','divider','bank post'].includes(o.role)));
      assert.ok(h.par>=3 && h.par<=8);
      assert.deepEqual(h.routes[0],h.route);
      for(const route of h.routes){
        assert.deepEqual([route[0].x,route[0].z],h.tee);
        assert.deepEqual([route.at(-1).x,route.at(-1).z],h.cup);
        for(const n of route)assert.ok(ringContact(h.boundary,n.x,n.z).inside,h.name);
      }
      if(h.platforms.length){
        const p=h.platforms.at(-1);
        assert.equal(p.role,'cup');assert.equal(p.top,h.cupHeight);
        assert.ok(platformFootprint(p,...h.cup).dist>1.25);
        assert.equal(cupHeight(h),p.top);
        assert.ok(p.top-surfaceAt(h,...h.cup).height>.55);
      }
      for(const r of h.ramps.filter(r=>r.platformIndex!==undefined)){
        const p=h.platforms[r.platformIndex],arrival=platformFootprint(p,...r.landing);
        assert.ok(arrival?.inside && arrival.dist>.55);
        assert.ok(r.length>3.6 && r.width>2.4 && rampLip(r)<r.length);
        if(r.sourcePlatform===undefined)continue;
        const source=h.platforms[r.sourcePlatform];
        assert.equal(source.top,r.base);
        assert.ok(p.top>source.top+.70);
        assert.equal(playableSurface(h,...r.staging).height,source.top);
        for(const f of [0,r.length*.5,r.length])for(const s of [-r.width/2,r.width/2]){
          const x=r.x+Math.sin(r.angle)*f+Math.cos(r.angle)*s;
          const z=r.z-Math.cos(r.angle)*f+Math.sin(r.angle)*s;
          assert.ok(platformFootprint(source,x,z)?.inside,'Elevated ramp overhang on '+h.name);
        }
      }
    }
  }
});

// Invert the flat-turf rolling distance for a neutral face/path. Every swing
// still runs through the host solver and comes to rest before another is taken.
function puttSpeed(distance) {
  let lo=.35,hi=9.5;
  for(let i=0;i<28;i++){
    const v=(lo+hi)/2,run=v/.105-.88/(.105**2)*Math.log1p(.105*v/.88);
    if(run<distance)lo=v;else hi=v;
  }
  return (lo+hi)/2;
}
function play(state,h,aim,speed) {
  const ball=state.balls[0];
  assert.ok(strike(state,0,{aim,speed,face:0,path:0},h));
  for(let k=0;k<9000 && ball.phase==='moving';k++)step(state,h);
  assert.notEqual(ball.phase,'moving');
}
test('full rounds can be played tee to cup along the authored routes within the stroke limit',()=>{
  for(const seed of [42,102,91345,1923,0,1,13,23779]) {
    const course=generateCourse(seed),state=newRound(1,seed,course);
    for(const [i,h] of course.entries()){
      const ball=state.balls[0],id=seed+' '+h.name;
      for(const target of h.route.slice(1)){
        if(ball.done)break;
        if(target.kind==='landing')continue;
        const dx=target.x-ball.x,dz=target.z-ball.z,d=Math.hypot(dx,dz);
        if(d>.15 || target.kind==='cup')
          play(state,h,Math.atan2(dx,-dz),puttSpeed(d+(target.kind==='cup'?.42:.024)));
        if(target.kind==='staging' && target.rampIndex!==undefined){
          const r=h.ramps[target.rampIndex];
          play(state,h,r.angle,r.platformIndex===undefined?8.68:r.base?7.40:7.08);
          if(r.platformIndex!==undefined)
            assert.ok(platformFootprint(h.platforms[r.platformIndex],ball.x,ball.z)?.inside,id+' landing');
        }
      }
      assert.ok(ball.sunk && ball.strokes<=STROKE_LIMIT,id);
      if(i<course.length-1)assert.ok(nextHole(state,course));
    }
  }
});

test('the second ramp, vent, portal and covered lanes work from their actual approaches',()=>{
  for(const seed of [0,1,42,102,91345])for(const h of generateCourse(seed)){
    function from(x,z){
      const state=newRound(1,seed,[h]);
      Object.assign(state.balls[0],{x,z,y:playableSurface(h,x,z).height+RADIUS});
      return state;
    }
    const geyser=h.devices.find(d=>d.kind==='geyser');
    if(geyser){
      const s=from(geyser.x,geyser.z+1.45);
      play(s,h,0,2.15);
      const b=s.balls[0];
      assert.ok(platformFootprint(h.platforms.at(-1),b.x,b.z)?.inside);
      assert.ok(Math.abs(b.y-h.cupHeight-RADIUS)<.01);
    }
    const portal=h.devices.find(d=>d.kind==='portal');
    if(portal){
      const s=from(portal.x,portal.z+1.4);
      play(s,h,0,2.4);
      assert.equal(s.balls[0].warps,1);
      assert.ok(s.balls[0].z<portal.z-4);
    }
    for(const tube of h.tubes) {
      const a=tube.points[0],b=tube.points.at(-1),s=from(a[0],a[2]+.80);
      play(s,h,0,5.3);
      assert.ok(s.balls[0].z<b[2]-.3,h.name);
    }
    const ramps=h.ramps.filter(r=>r.platformIndex===0 && r.sourcePlatform===undefined);
    if(ramps.length===2){
      const r=ramps[1],s=from(...r.staging);
      play(s,h,r.angle,7.08);
      assert.ok(platformFootprint(h.platforms[0],s.balls[0].x,s.balls[0].z)?.inside);
    }
  }
});
