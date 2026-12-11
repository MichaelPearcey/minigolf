import test from 'node:test';
import assert from 'node:assert/strict';
import {newRound,strike,step,RADIUS,STEP} from '../js/course.js';
import {moverPose,deckRings,channelAt} from '../js/hazards.js';
import {surfaceAt,generateExpeditionCourse as generateCourse} from '../js/layouts.js';

const plain={tee:[0,4],cup:[5,-18],boundary:[[-8,15],[-8,-20],[8,-20],[8,15]],
  ramps:[],terrain:[],obstacles:[],movers:[],devices:[]};
const putt=(speed,aim=0)=>({aim,speed,face:0,path:0});
function roll(s,h,watch=()=>{}){
  for(let i=0;i<9000 && s.balls[0].phase==='moving';i++){step(s,h);watch(s.balls[0]);}
  assert.notEqual(s.balls[0].phase,'moving');
}

test('a flat shot cannot snap onto a higher deck and a missed full-width gap restores its own lie',()=>{
  const h={...plain,tee:[3,1],crossings:[{nearZ:0,farZ:-1.4,rise:.8}]};
  assert.equal(deckRings(h).length,2);
  for(const ring of deckRings(h))assert(ring.every(([,z])=>!channelAt(h,z)));
  for(const speed of [2.4,5,9.5]){
    const s=newRound(1,1,[h]);strike(s,0,putt(speed),h);
    let jumpedUp=false;roll(s,h,b=>{if(b.y>.45&&b.z<-.8)jumpedUp=true;});
    const b=s.balls[0];assert(!jumpedUp);assert.equal(b.recovered,'water');assert.equal(b.strokes,1);
    assert.deepEqual([b.x,b.z],h.tee);
  }
});

test('an actual shot lands on each successive elevated terrace of a generated hole',()=>{
  const h=generateCourse(42).find(h=>h.crossings.length===2);
  let elevation=0;
  for(const c of h.crossings){
    const s=newRound(1,42,[h]),b=s.balls[0];
    [b.x,b.z]=c.staging;b.y=surfaceAt(h,b.x,b.z).height+RADIUS;
    assert(Math.abs(b.y-elevation-RADIUS)<1e-6);
    strike(s,0,putt(8.8,h.ramps[c.rampIndex].angle),h);
    let flew=false,landed=false;
    for(let i=0;i<1800&&!landed;i++){
      step(s,h);if(channelAt(h,b.z)===c && !b.grounded)flew=true;
      landed=flew&&b.z<c.farZ&&b.grounded;
    }
    elevation+=c.rise;
    assert(landed);assert(b.y>=elevation+RADIUS-.015);assert(!b.recovered);
  }
});

test('conveyors carry, geysers launch, and paired portals send a putt out in the marked direction',()=>{
  const belt={kind:'belt',x:0,z:2.8,angle:0,r:1,length:4,width:2};
  const geyser={kind:'geyser',x:0,z:3,angle:0,r:.75};
  const gates=[3,-8].map((z,i)=>({kind:'portal',x:i*1.5,z,r:.8,angle:i*Math.PI/2,pair:1}));
  for(const device of [[belt],[geyser],gates]){
    const h={...plain,devices:device},s=newRound(1,1,[h]);
    strike(s,0,putt(2.2),h);let peak=0,boost=0,warped=false;
    roll(s,h,b=>{
      peak=Math.max(peak,b.y);boost=Math.max(boost,-b.vz);
      if(b.warps===1&&b.x>1.8&&b.vx>1.5&&Math.abs(b.z+8)<.05)warped=true;
    });
    if(device[0]===belt)assert(boost>4);
    if(device[0]===geyser)assert(peak>1.2);
    if(device===gates){assert(warped);assert.equal(s.balls[0].warps,1);}
    assert.equal(s.balls[0].strokes,1);
  }
});

test('pinball drums kick harder than stone, and swinging and orbiting colliders move at their visible velocity',()=>{
  function rebound(kind){
    const h={...plain,obstacles:[{kind,a:[0,1],b:[0,1],r:.55,height:.72}]};
    const s=newRound(1,1,[h]);strike(s,0,putt(4),h);let outgoing=0;roll(s,h,b=>{outgoing=Math.max(outgoing,b.vz);});return outgoing;
  }
  assert(rebound('drum')>rebound('stone')+1.6);
  for(const mode of ['swing','orbit']){
    const m={mode,x:0,z:0,angle:0,amplitude:1.1,half:1.05,r:.22,height:.55,rate:1.2,phase:0};
    const time=.43,pose=moverPose(m,time),later=moverPose(m,time+STEP*.001),dt=STEP*.001;
    for(const [component,velocity] of [['x','vx'],['z','vz'],['angle','omega']]){
      assert(Math.abs((later[component]-pose[component])/dt-pose[velocity])<.001);
    }
    const h={...plain,movers:[m],tee:mode==='swing'?[.8,.72]:[1.22,1.0]},s=newRound(1,1,[h]);
    for(let i=0;i<600&&s.balls[0].phase==='ready';i++)step(s,h);
    assert.equal(s.balls[0].phase,'moving');assert.equal(s.balls[0].strokes,0);
  }
});
