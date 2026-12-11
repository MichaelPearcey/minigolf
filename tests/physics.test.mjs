import test from 'node:test';
import assert from 'node:assert/strict';
import {newRound,nextHole,strike,acceptGuestShot,step,STEP,RADIUS,CUP_DEPTH,STROKE_LIMIT} from '../js/course.js';
import {generateCourse,surfaceAt,HOLE_COUNT} from '../js/layouts.js';
import {cupHeight} from '../js/platforms.js';
import {moverPose,tubeContact,jumpGapAt,TUBE_WALL} from '../js/hazards.js';

const flat={tee:[0,1.25],cup:[0,0],boundary:[[-5,-10],[5,-10],[5,10],[-5,10]],obstacles:[],terrain:[]};
const shot=(speed,aim=0)=>({aim,face:0,path:0,speed});
function settle(s,h,visit=()=>{}){
  for(let i=0;i<9000 && s.balls.some(b=>b.phase==='moving');i++){
    step(s,h,STEP);visit();
  }
  assert(!s.balls.some(b=>b.phase==='moving'));
}

test('each ball may start and stop independently; retries cannot spend another stroke',()=>{
  const s=newRound(2,77,[flat]);
  const guest={seed:77,hole:0,number:1,shot:shot(5,1.4)};
  assert(strike(s,0,shot(.45,1),flat));
  assert(acceptGuestShot(s,guest,[flat]));
  assert(!acceptGuestShot(s,guest,[flat]));
  assert(!strike(s,0,shot(4),flat));
  for(let i=0;i<240 && s.balls[0].phase==='moving';i++)step(s,flat);
  assert.deepEqual(s.balls.map(b=>b.phase),['ready','moving']);
  assert(strike(s,0,shot(2),flat));
  assert.deepEqual(s.balls.map(b=>b.strokes),[2,1]);
  settle(s,flat);
  assert(!acceptGuestShot(s,guest,[flat]));
  assert(!acceptGuestShot(s,{...guest,number:2,hole:1},[flat]));
  assert(!acceptGuestShot(s,{...guest,number:2,seed:76},[flat]));
});

test('a centered putt falls to the bottom; a grazing putt dips into the cup and lips out',()=>{
  const soft=newRound(1,1,[flat]);
  strike(soft,0,shot(2),flat);
  let fell=false;
  settle(soft,flat,()=>{if(soft.balls[0].y<-.1 && !soft.balls[0].sunk)fell=true;});
  assert(fell);assert(soft.balls[0].sunk);assert.equal(soft.balls[0].y,-CUP_DEPTH+RADIUS);
  const hard=newRound(1,1,[flat]),b=hard.balls[0];b.x=.26;
  strike(hard,0,shot(3.2),flat);
  let dipped=false,escaped=false;
  settle(hard,flat,()=>{
    const distance=Math.hypot(b.x,b.z);
    if(distance<.36 && b.y<RADIUS-.01)dipped=true;
    if(dipped && distance>.55 && b.y>=RADIUS-.001)escaped=true;
  });
  assert(escaped);assert(!b.sunk);assert.equal(b.phase,'ready');assert.equal(hard.scores[0][0],null);
});

test('a crest gives a putt vertical velocity, then gravity brings it back onto the green',()=>{
  const h={...flat,tee:[0,3],cup:[2,-5],terrain:[{x:0,z:0,rx:2.5,rz:1.85,rise:.48,cos:1,sin:0}]};
  const s=newRound(1,4,[h]), b=s.balls[0];
  strike(s,0,shot(7),h);
  let airborne=false,landed=false;
  settle(s,h,()=>{
    if(!b.grounded && b.y-surfaceAt(h,b.x,b.z).height-RADIUS>.15)airborne=true;
    if(airborne && b.grounded)landed=true;
  });
  assert(landed);assert(!b.recovered);assert.equal(b.phase,'ready');
});

test('airborne ball clears a low rail and returns to its lie after leaving the island',()=>{
  const s=newRound(1,1,[flat]), b=s.balls[0];
  strike(s,0,shot(6),flat);
  b.x=4.8;b.y=.9;b.vx=5;b.vy=.4;b.vz=0;
  let crossed=false;
  settle(s,flat,()=>{if(b.x>5.5&&b.y>0)crossed=true;});
  assert(crossed);assert(b.recovered);assert.deepEqual([b.x,b.y,b.z],b.lie);assert.equal(b.strokes,1);
});

test('one finished ball waits, both finish all 18 holes, and the stroke cap is per player',()=>{
  const course=generateCourse(91345),s=newRound(2,91345,course);
  for(let i=0;i<HOLE_COUNT;i++){
    const h=course[i];assert.equal(s.hole,i);
    for(const [player,b] of s.balls.entries()){
      b.x=h.cup[0];b.z=h.cup[1]+.7;b.y=cupHeight(h)+RADIUS;
      if(i===7 && player===1){
        b.strokes=STROKE_LIMIT-1;strike(s,player,shot(.4,Math.PI),h);
      }else strike(s,player,shot(1.3),h);
      settle(s,h);
      if(player===0){assert.equal(s.phase,'play');assert(!nextHole(s,course));}
    }
    assert.equal(s.phase,'score');
    assert.equal(nextHole(s,course),i<HOLE_COUNT-1);
  }
  assert(s.scores.every(row=>row.length===18&&row.every(Number.isInteger)));
  assert.equal(s.scores[1][7],STROKE_LIMIT);
});

test('open tube mouths, inside and outside shell contacts, and a curved banked passage',()=>{
  const radius=.55;
  const points=Array.from({length:33},(_,i)=>{
    const t=i/32;
    return [1.5*(t-Math.sin(t*2*Math.PI)/(2*Math.PI)),radius+.27*Math.sin(t*Math.PI)**2,2-4*t];
  });
  const tube={radius,points};
  const straight={radius,points:[[0,radius,2],[0,radius,-2]]};
  const probe=(x,y,z)=>tubeContact(straight,{x,y,z},RADIUS);
  assert.equal(probe(0,radius,2.03),null);
  assert(probe(radius-.07,radius,0).nx<-.99);
  assert(probe(radius+TUBE_WALL+.07,radius,0).nx>.99);
  assert(probe(radius,radius,2.08).nz>.99);
  const h={...flat,tee:[0,3.1],cup:[4,-8],tubes:[tube]},s=newRound(1,7,[h]),b=s.balls[0];
  strike(s,0,shot(4.9),h);
  let elevated=false,exitX;
  settle(s,h,()=>{
    if(Math.abs(b.z)<.5 && b.y>RADIUS+.18)elevated=true;
    if(b.z<-2.1 && exitX===undefined)exitX=b.x;
  });
  assert(elevated);assert(Math.abs(exitX-1.5)<radius);
});

test('both types of moving paddle can knock a stationary ball without charging a stroke',()=>{
  const base={x:0,z:0,angle:0,half:.95,height:.37,r:.18,phase:0,amplitude:1,rate:1.3};
  for(const mode of ['slide','spin']){
    const m={...base,mode},h={...flat,movers:[m],tee:mode==='slide'?[0,.8]:[.66,.55]};
    const s=newRound(1,42,[h]),b=s.balls[0];
    for(let i=0;i<540&&b.phase==='ready';i++)step(s,h);
    assert.equal(b.phase,'moving');assert.equal(b.strokes,0);assert(b.vz>.35);
    const pose=moverPose(m,s.time),later=moverPose(m,s.time+.00001);
    assert(Math.abs((later.x-pose.x)/.00001-pose.vx)<.001);
    assert(Math.abs((later.z-pose.z)/.00001-pose.vz)<.001);
    assert(Math.abs((later.angle-pose.angle)/.00001-pose.omega)<.001);
  }
});

test('water jump rewards a carried shot and returns a short shot to its lie',()=>{
  const ramp={x:0,z:0,angle:0,length:3.2,width:2,rise:.8,jumpGap:{start:3.24,end:4.28,width:1.56}};
  const h={...flat,tee:[0,1.1],cup:[3,-8],ramps:[ramp]};
  const short=newRound(1,1,[h]);strike(short,0,shot(5.4),h);settle(short,h);
  assert.equal(short.balls[0].recovered,'water');
  assert.deepEqual([short.balls[0].x,short.balls[0].z],h.tee);
  assert.equal(short.balls[0].strokes,1);
  const carried=newRound(1,1,[h]),b=carried.balls[0];
  strike(carried,0,shot(6.4),h);let airborne=false,landed=false;
  settle(carried,h,()=>{
    if(jumpGapAt(h,b.x,b.z)&&!b.grounded&&b.y>.6)airborne=true;
    if(airborne&&b.z< -ramp.jumpGap.end&&b.grounded)landed=true;
  });
  assert(landed);assert(!b.recovered);
});
