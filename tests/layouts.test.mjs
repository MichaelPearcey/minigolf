import test from 'node:test';
import assert from 'node:assert/strict';
import {generateCourse,HOLE_COUNT,surfaceAt} from '../js/layouts.js';

function distance2(x,z,a,b) {
  const dx=b[0]-a[0], dz=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
  return (x-a[0]-t*dx)**2+(z-a[1]-t*dz)**2;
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
  for(let j=0;j<rows;j++) {
    const z=zmin+(j-1)*spacing;
    const near=edges.filter(([a,b])=>z>=Math.min(a[1],b[1])-clearance && z<=Math.max(a[1],b[1])+clearance);
    const crossings=[];
    for(const [a,b] of near)if((a[1]>z)!==(b[1]>z))
      crossings.push(a[0]+(z-a[1])*(b[0]-a[0])/(b[1]-a[1]));
    crossings.sort((a,b)=>a-b);
    for(let i=1;i<cols-1;i++) {
      const x=xmin+(i-1)*spacing;
      if(crossings.filter(hit=>x<hit).length%2===0)continue;
      if(near.some(([a,b])=>distance2(x,z,a,b)<clearance2))continue;
      if(h.obstacles.some(o=>distance2(x,z,o.a,o.b)<(o.r+clearance)**2))continue;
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
  assert.ok(first.some(h=>h.obstacles.length>1));
  assert.ok(first.some(h=>h.terrain.length));
});

test('seeded fairways have connected clearance, level pads and positive winding',()=>{
  for(let i=0;i<128;i++) {
    const seed=Math.imul(i,0x9e3779b9)>>>0;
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
  for(const h of generateCourse(824321))for(let x=-3;x<3;x+=.43)for(let z=-5;z<5;z+=.39) {
    const {height,dx,dz}=surfaceAt(h,x,z);
    assert.ok(height>=0 && height<.5);
    assert.ok(Math.hypot(dx,dz)<.55);
    assert.ok(Math.abs(dx-(surfaceAt(h,x+e,z).height-surfaceAt(h,x-e,z).height)/(2*e))<1e-6);
    assert.ok(Math.abs(dz-(surfaceAt(h,x,z+e).height-surfaceAt(h,x,z-e).height)/(2*e))<1e-6);
  }
});
