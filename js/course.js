export const RADIUS = 0.15;
export const CUP_RADIUS = 0.36;
export const STROKE_LIMIT = 12;
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const layouts = [
  {
    name: 'Palm Straight', par: 2, tee: [0, 5.05], cup: [0, -5.32],
    outline: [[-1.45,6.6],[-2.04,5.65],[-2.04,2.1],[-2.2,-1.6],[-2.9,-4.0],[-2.65,-6.1],[-1.4,-7.05],[.6,-7.17],[2.25,-6.6],[2.95,-5.25],[2.8,-3.75],[2.07,-1.5],[2.02,2.1],[2.02,5.65],[1.47,6.6],[0,6.88]],
    obstacle: null
  },
  {
    name: 'Pebble Pass', par: 3, tee: [-.7, 5.05], cup: [.62,-5.35],
    outline: [[-1.65,6.65],[-2.6,5.45],[-2.75,2.6],[-3.28,.0],[-3.12,-1.82],[-2.45,-3.6],[-2.25,-5.95],[-1.05,-7.1],[1.05,-7.18],[2.85,-6.45],[3.24,-4.95],[2.71,-2.55],[3.05,-.35],[3.16,1.5],[2.35,3.3],[2.02,5.65],[1.02,6.65],[-.3,6.95]],
    obstacle: { a: [-.68,-.15], b: [.75,.22], r: .5 }
  }
];

function smoothBoundary(points) {
  const ring = [];
  for (let i=0; i<points.length; i++) {
    const [a,b,c,d] = [-1,0,1,2].map(k => points[(i+k+points.length)%points.length]);
    for (let j=0;j<8;j++) {
      const t=j/8;
      ring.push(b.map((v,k) => .5*((2*v)+(-a[k]+c[k])*t+
        (2*a[k]-5*v+4*c[k]-d[k])*t*t+(-a[k]+3*v-3*c[k]+d[k])*t*t*t)));
    }
  }
  return ring;
}
export const holes = layouts.map(h => ({...h, boundary: smoothBoundary(h.outline)}));
export function teeBall(h, player, count) {
  return { x:h.tee[0]+(count===2 ? (player ? .23 : -.23) : 0), z:h.tee[1],
    vx:0, vz:0, spin:0, strokes:0, done:false, sunk:false };
}
export function newRound(count) {
  return {hole:0, turn:0, phase:'ready', serial:0, count,
    balls:Array.from({length:count},(_,i)=>teeBall(holes[0],i,count)),
    scores:Array.from({length:count},()=>[null,null]), last:null};
}
export function nextHole(s) {
  if(s.phase!=='score' || s.hole!==0) return;
  s.hole=1; s.turn=0; s.phase='ready'; s.serial++; s.last=null;
  s.balls=s.balls.map((_,i)=>teeBall(holes[1],i,s.count));
}
export function strike(s, player, shot) {
  if(s.phase!=='ready' || s.turn!==player || !shot ||
    !['aim','face','path','speed'].every(k=>Number.isFinite(shot[k]))) return false;
  const b=s.balls[player], face=clamp(shot.face,-.78,.78), path=clamp(shot.path,-.95,.95);
  const speed=clamp(shot.speed,.35,9.5), angle=shot.aim+face*.76+path*.24;
  b.vx=Math.sin(angle)*speed; b.vz=-Math.cos(angle)*speed;
  b.spin=clamp((face-path)*speed*1.9,-10,10); b.strokes++;
  s.last={aim:shot.aim,speed,face,path,spin:b.spin}; s.phase='rolling'; s.serial++;
  return true;
}
function bounce(b, a, c, radius) {
  const dx=c[0]-a[0], dz=c[1]-a[1];
  const t=clamp(((b.x-a[0])*dx+(b.z-a[1])*dz)/(dx*dx+dz*dz || 1),0,1);
  const ox=b.x-a[0]-t*dx, oz=b.z-a[1]-t*dz, dist=Math.hypot(ox,oz);
  if(dist>=radius || dist<1e-8) return false;
  const nx=ox/dist, nz=oz/dist, normal=b.vx*nx+b.vz*nz;
  b.x+=nx*(radius-dist); b.z+=nz*(radius-dist);
  if(normal>=0) return false;
  const tangent=(b.vx*(-nz)+b.vz*nx)*.91+b.spin*.032;
  b.vx=-.74*normal*nx-tangent*nz; b.vz=-.74*normal*nz+tangent*nx;
  b.spin*=.58; return true;
}
function endStroke(s,b,sunk) {
  b.vx=b.vz=b.spin=0; b.sunk=sunk; b.done=sunk || b.strokes>=STROKE_LIMIT;
  if(b.done) s.scores[s.turn][s.hole]=b.strokes;
  s.serial++;
  if(s.balls.every(p=>p.done)) { s.phase='score'; return; }
  const other=(s.turn+1)%s.count;
  if(!s.balls[other].done) s.turn=other;
  s.phase='ready';
}
// Fixed 120 Hz integration keeps the ball inside even the rounded corner rails.
export function step(s,dt) {
  if(s.phase!=='rolling') return;
  const h=holes[s.hole], b=s.balls[s.turn];
  const speed=Math.hypot(b.vx,b.vz), next=Math.max(0,speed-(.88+.105*speed)*dt);
  const angle=b.spin*.085*dt, cs=Math.cos(angle), sn=Math.sin(angle);
  const k=speed>0?next/speed:0, vx=b.vx, vz=b.vz;
  b.vx=(vx*cs-vz*sn)*k; b.vz=(vx*sn+vz*cs)*k; b.spin*=Math.exp(-1.35*dt);
  b.x+=b.vx*dt; b.z+=b.vz*dt;
  let impact=false;
  for(let i=0;i<h.boundary.length;i++)
    impact=bounce(b,h.boundary[i],h.boundary[(i+1)%h.boundary.length],RADIUS)||impact;
  if(h.obstacle) impact=bounce(b,h.obstacle.a,h.obstacle.b,h.obstacle.r+RADIUS)||impact;
  const dx=h.cup[0]-b.x, dz=h.cup[1]-b.z, dist=Math.hypot(dx,dz);
  if(dist<CUP_RADIUS*.88 && (next<2.2 || (next<3.65 && dist<CUP_RADIUS*.54))) {
    b.x=h.cup[0]; b.z=h.cup[1]; endStroke(s,b,true); return 'cup';
  }
  if(dist<CUP_RADIUS+.07 && next<1.9) { b.vx+=dx*dt*8; b.vz+=dz*dt*8; }
  if(next<.045) { endStroke(s,b,false); return 'stop'; }
  return impact?'rail':undefined;
}
