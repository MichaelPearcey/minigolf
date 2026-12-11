import test from 'node:test';
import assert from 'node:assert/strict';
import {newRound,strike,step,RADIUS,CUP_DEPTH} from '../js/course.js';
import {surfaceAt,generateCourse} from '../js/layouts.js';
import {platformAt,platformFootprint,platformSurface,playableSurface,cupHeight} from '../js/platforms.js';

const ring=(near,far,width)=>[[-width,near],[-width,far],[width,far],[width,near]];
const low={top:.87,ring:ring(0,-8.4,2)};
const high={top:1.72,ring:ring(-8.7,-18,2)};
const ramp={x:0,z:4.5,angle:0,length:3.7,width:2.4,rise:1};
const fixture={tee:[0,6],cup:[0,-16],boundary:ring(12,-20,7),obstacles:[],
  ramps:[ramp,{...ramp,z:-4,base:low.top}],platforms:[low,high]};

function shoot(s,h,speed,aim=0,observe=()=>{}){
  const b=s.balls[0];
  assert(strike(s,0,{aim,face:0,path:0,speed},h));
  for(let i=0;i<9000&&b.phase==='moving';i++){step(s,h);observe(b);}
  assert.notEqual(b.phase,'moving');
  return b;
}

test('a low putt rebounds from a tall cup platform instead of crossing it or scoring from below',()=>{
  const h={...fixture,tee:[0,1.6],cup:[0,-1],platforms:[{ring:ring(0,-4,2),top:2.6}],ramps:[]};
  const s=newRound(1,4,[h]);
  let reached=Infinity,peak=0,rebound=false;
  const b=shoot(s,h,7,0,b=>{
    reached=Math.min(reached,b.z);peak=Math.max(peak,b.y);rebound||=b.vz>1;
  });
  assert(rebound);
  assert(reached>=RADIUS-.001);
  assert(peak<=RADIUS+.002);
  assert.equal(b.sunk,false);
  // A ball already at the x/z of the cup but below the slab has never passed
  // its lip. Resolve the solid wall without awarding a hole-in-one.
  const beneath=newRound(1,4,[h]),probe=beneath.balls[0];
  Object.assign(probe,{x:0,z:-1,y:RADIUS});
  const rejected=shoot(beneath,h,.4);
  assert(!rejected.sunk);assert(rejected.y<.2);
});

test('ramps carry a real putt onto a raised surface where it settles and can strike again',()=>{
  const s=newRound(1,4,[fixture]);
  let flew=false,landed=false;
  const b=shoot(s,fixture,7,0,b=>{
    if(!b.grounded&&b.y>low.top+RADIUS)flew=true;
    if(flew&&b.grounded&&platformAt(fixture,b.x,b.z)===low)landed=true;
  });
  assert(landed);assert.equal(b.phase,'ready');assert(!b.recovered);
  assert(Math.abs(b.y-playableSurface(fixture,b.x,b.z).height-RADIUS)<.003);
  const x=b.x;
  shoot(s,fixture,.9,Math.PI/2);
  assert(b.x>x+.2);assert.equal(b.strokes,2);
  assert.equal(platformAt(fixture,b.x,b.z),low);
});

test('a second ramp rises from its own deck, launches above the next wall, and sinks an elevated cup',()=>{
  const h={...fixture,tee:[0,-2.8]};
  const s=newRound(1,5,[h]),ball=s.balls[0];
  assert.equal(ball.y,low.top+RADIUS);
  const onRamp=platformSurface(low,h,0,-6);
  assert(onRamp.height>low.top+.30&&onRamp.dz<-.30);
  assert.equal(surfaceAt(h,0,-6).height,0);
  let airborne=false,landed=false,entered=false;
  const b=shoot(s,h,8,0,b=>{
    if(b.z<-7.45&&b.y>high.top+RADIUS&&!b.grounded)airborne=true;
    if(airborne&&b.z<-8.7&&b.grounded)landed=true;
    if(landed&&Math.hypot(b.x-h.cup[0],b.z-h.cup[1])<.3&&b.y<high.top)entered=true;
  });
  assert(landed&&entered);assert(b.sunk);
  assert.equal(b.y,cupHeight(h)-CUP_DEPTH+RADIUS);
  assert.equal(s.scores[0][0],1);
});

test('walking off an unrailed platform edge gives a fall back to the original turf',()=>{
  const h={...fixture,tee:[1.43,-2],ramps:[],platforms:[low]};
  const s=newRound(1,4,[h]);let fell=false;
  const b=shoot(s,h,2.6,Math.PI/2,b=>{
    if(b.x>2+RADIUS && !b.grounded && b.y<low.top)fell=true;
  });
  assert(fell);assert(!b.recovered);
  assert(Math.abs(b.y-RADIUS)<.001);assert.equal(b.phase,'ready');
});

test('the footprint has outward normals for both winding orders and preserves a concave notch',()=>{
  const concave=[[-2,-2],[2,-2],[2,0],[0,0],[0,2],[-2,2]];
  for(const vertices of [concave,[...concave].reverse()]){
    const p={ring:vertices,top:1};
    assert(!platformFootprint(p,.5,1));
    assert(platformFootprint(p,-.5,1).inside);
    for(const x of [-.001,0,.001]){
      const edge=platformFootprint(p,x,1,.15);
      assert(edge.nx>.999&&Math.abs(edge.nz)<.001);
    }
  }
});

test('each marked platform approach in a generated round lands a putt on the intended deck',()=>{
  let firstStage=0,secondStage=0;
  for(const h of generateCourse(42))for(const r of h.ramps){
    if(r.platformIndex===undefined)continue;
    const p=h.platforms[r.platformIndex];
    const reached=[6.4,7,7.6,8.2,8.8,9.4].some(speed=>{
      const s=newRound(1,42,[h]),b=s.balls[0];
      [b.x,b.z]=r.staging;b.y=playableSurface(h,b.x,b.z).height+RADIUS;
      let landed=false;
      shoot(s,h,speed,r.angle,ball=>{
        if(ball.grounded && Math.abs(ball.y-p.top-RADIUS)<.015 && platformFootprint(p,ball.x,ball.z))landed=true;
      });
      return landed&&!b.recovered&&platformAt(h,b.x,b.z)===p;
    });
    assert(reached,h.name);
    if(r.base>0)secondStage++;else firstStage++;
  }
  assert(firstStage>0&&secondStage>0);
});
