import {HOLE_COUNT, surfaceAt} from './layouts.js?v=6';
import {moverPose,tubeContact,poolContact,POOL_DEPTH,channelAt} from './hazards.js?v=6';
import {cupHeight,platformFootprint,platformSurface,playableSurface,ringContact} from './platforms.js?v=6';

export const RADIUS = 0.15;
export const CUP_RADIUS = 0.36;
export const LIP_RADIUS = 0.025;
export const CUP_DEPTH = 0.55;
export const STROKE_LIMIT = 12;
export const STEP = 1 / 240;
export const SOUNDS = {rail:1,cup:2,recovery:4,device:8};
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const GRAVITY = 9.81;
const RAIL_WIDTH = 0.25;
const RAIL_HEIGHT = 0.21;

function teeBall(h, player, count) {
  const x = h.tee[0] + (count === 2 ? (player === 0 ? -.23 : .23) : 0);
  const z = h.tee[1], y = playableSurface(h,x,z).height + RADIUS;
  return {x,y,z, vx:0,vy:0,vz:0, spin:0, phase:'ready', strokes:0, done:false,
    sunk:false, last:null, lie:[x,y,z], elapsed:0, stillTime:0, grounded:true, recovered:false};
}

export function newRound(count, seed, course) {
  return {count,seed,hole:0,time:0,serial:0,phase:'play',
    balls:Array.from({length:count},(_,i)=>teeBall(course[0],i,count)),
    scores:Array.from({length:count},()=>Array(HOLE_COUNT).fill(null))};
}

export function nextHole(s, course) {
  if (s.phase !== 'score' || s.hole >= HOLE_COUNT-1) return false;
  s.hole++;
  s.time=0;
  s.balls = s.balls.map((_,i)=>teeBall(course[s.hole],i,s.count));
  s.phase = 'play';
  s.serial++;
  return true;
}

export function strike(s, player, shot, h) {
  const b = s.balls[player];
  if (s.phase !== 'play' || b?.phase !== 'ready' || !shot ||
      !['aim','face','path','speed'].every(k=>Number.isFinite(shot[k]))) return false;
  const face = clamp(shot.face,-.78,.78), path = clamp(shot.path,-.95,.95);
  const speed = clamp(shot.speed,.35,9.5), angle = shot.aim + .76*face + .24*path;
  const x = Math.sin(angle), z = -Math.cos(angle), ground = playableSurface(h,b.x,b.z);
  const normal=b.support;
  const y = normal ? -(normal[0]*x+normal[2]*z)/normal[1] : ground.dx*x + ground.dz*z;
  const scale = speed / Math.hypot(1,y);
  b.lie = [b.x,b.y,b.z];
  b.vx=x*scale; b.vy=y*scale; b.vz=z*scale;
  b.spin=clamp((face-path)*speed*1.9,-10,10);
  b.last={aim:shot.aim,speed,face,path,spin:b.spin};
  b.phase='moving'; b.strokes++; b.elapsed=b.stillTime=0; b.recovered=false;b.enteredCup=false;
  s.serial++;
  return true;
}

export function acceptGuestShot(s, request, course) {
  return s.count===2 && request.seed===s.seed && request.hole===s.hole &&
    request.number===s.balls[1].strokes+1 && strike(s,1,request.shot,course[s.hole]);
}

function finish(s, player, sunk) {
  const b = s.balls[player];
  b.vx=b.vy=b.vz=b.spin=0;
  b.sunk=sunk;
  b.done=sunk || b.strokes>=STROKE_LIMIT;
  b.phase=b.done?'done':'ready';
  b.elapsed=0;
  if (b.done) s.scores[player][s.hole]=b.strokes;
  if (s.balls.every(ball=>ball.done)) s.phase='score';
  s.serial++;
}

// Project the sphere out of a solid, then apply the impulse along its 3D normal.
// Tangential velocity survives a grazing collision, including at the cup lip.
function contact(b,nx,ny,nz,penetration,restitution) {
  if (penetration < -1e-6) return false;
  const push=Math.max(0,penetration);
  b.x+=nx*push; b.y+=ny*push; b.z+=nz*push;
  const approach=b.vx*nx+b.vy*ny+b.vz*nz;
  if (approach<0) {
    const impulse=-(1+(approach<-.55?restitution:0))*approach;
    b.vx+=nx*impulse; b.vy+=ny*impulse; b.vz+=nz*impulse;
  }
  return true;
}

function closestOnSegment(x,z,a,c) {
  const dx=c[0]-a[0], dz=c[1]-a[1];
  const t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz || 1),0,1);
  return [a[0]+dx*t,a[1]+dz*t];
}

// Finite-height rails and bumpers have side, top and top-edge contacts.
// A sufficiently high airborne ball can clear them.
function prism(b, horizontal, nx, nz, top, surface, platformFloor=null) {
  const normalY=1/Math.hypot(1,surface.dx,surface.dz);
  if (horizontal>RADIUS || b.y>top+RADIUS/normalY || b.y<(platformFloor??top-1.1)) return 0;
  const y=(b.y-top)*normalY, side=Math.max(0,horizontal), up=Math.max(0,y);
  const exterior=Math.hypot(side,up);
  let ny, gap;
  if (exterior>0) {
    nx=nx*side-surface.dx*normalY*up; nz=nz*side-surface.dz*normalY*up; ny=normalY*up;
    const norm=Math.hypot(nx,ny,nz)||1;
    nx/=norm;nz/=norm;ny/=norm;gap=exterior;
  } else if (y>horizontal && (platformFloor===null || y>=-RADIUS)) {
    nx=-surface.dx*normalY;nz=-surface.dz*normalY;ny=normalY;gap=y;
  } else {ny=0; gap=horizontal;}
  const approach=b.vx*nx+b.vy*ny+b.vz*nz;
  if (!contact(b,nx,ny,nz,RADIUS-gap,ny>.65?.23:.74)) return 0;
  if (ny>.72 && (platformFloor===null || b.vx*nx+b.vy*ny+b.vz*nz<.12)) {
    b.grounded=true;
    if(platformFloor!==null)b.support=[nx,ny,nz];
  }
  if (approach<-.12 && ny<.65) {
    const tangent=(-nz*b.vx+nx*b.vz);
    const change=(b.spin*.03-tangent*.07);
    b.vx-=nz*change; b.vz+=nx*change; b.spin*=.62;
    return SOUNDS.rail;
  }
  return 0;
}

function groundContact(b, ground) {
  const n=1/Math.hypot(1,ground.dx,ground.dz);
  const hit=contact(b,-ground.dx*n,n,-ground.dz*n,
    RADIUS-(b.y-ground.height)*n,.22);
  if (hit && (b.vy-b.vx*ground.dx-b.vz*ground.dz)*n<.12) b.grounded=true;
}

function platformContacts(b,h,cupOpen,cupTop) {
  let sound=0;
  for(const p of h.platforms||[]){
    const edge=platformFootprint(p,b.x,b.z,RADIUS);
    if(!edge)continue;
    // The cylinder bored into the cup deck can extend into lower supporting
    // decks. Treat it as an opening only after the ball enters the mouth.
    if(cupOpen && p.top<=cupTop+1e-6 && platformFootprint(p,...h.cup))continue;
    const x=edge.inside?b.x:edge.qx,z=edge.inside?b.z:edge.qz;
    const top=platformSurface(p,h,x,z), floor=surfaceAt(h,x,z).height-RADIUS;
    sound|=prism(b,edge.inside?-edge.dist:edge.dist,edge.nx,edge.nz,top.height,top,floor);
  }
  return sound;
}

function sweptPaddle(b,m,pose,h){
  const cos=Math.cos(pose.angle),sin=Math.sin(pose.angle);
  const x=b.x-pose.x,z=b.z-pose.z;
  const along=clamp(x*cos+z*sin,-m.half,m.half);
  const dx=x-along*cos,dz=z-along*sin,d=Math.hypot(dx,dz);
  if(d>=m.r+RADIUS)return 0;
  const g=surfaceAt(h,b.x,b.z);
  if(b.y>g.height+m.height+RADIUS || b.y<g.height-RADIUS)return 0;
  const vx=pose.vx-pose.omega*z,vz=pose.vz+pose.omega*x;
  b.vx-=vx;b.vz-=vz;
  const sound=prism(b,d-m.r,d?dx/d:-sin,d?dz/d:cos,g.height+m.height,g);
  b.vx+=vx;b.vz+=vz;
  return sound;
}

// The deck ends are open. A low shot can hit the vertical face but cannot
// acquire the upper deck's height simply by crossing its footprint.
function channelContact(b,h,c){
  const near=b.z>(c.nearZ+c.farZ)/2;
  const edgeZ=near?c.nearZ:c.farZ;
  const distance=Math.abs(b.z-edgeZ);
  if(distance>=RADIUS)return 0;
  const ground=surfaceAt(h,b.x,edgeZ);
  if(b.y<ground.height-RADIUS && b.y>-1.5){
    const nz=near?-1:1;
    const hit=b.vz*nz<-.25;
    contact(b,0,0,nz,RADIUS-distance,.48);
    return hit?SOUNDS.rail:0;
  }
  return prism(b,distance,0,near?-1:1,ground.height,ground);
}

function devices(b,h,time,dt){
  for(const d of h.devices||[]){
    const dx=b.x-d.x,dz=b.z-d.z,reach=d.kind==='belt'?Math.hypot(d.length,d.width)/2:d.r+.2;
    if(Math.abs(dx)>reach||Math.abs(dz)>reach)continue;
    const sn=Math.sin(d.angle),cs=Math.cos(d.angle);
    const along=dx*sn-dz*cs,across=dx*cs+dz*sn;
    const ground=surfaceAt(h,b.x,b.z),height=b.y-ground.height;
    if(d.kind==='belt'){
      if(Math.abs(along)>d.length/2||Math.abs(across)>d.width/2||height>RADIUS+.065||!b.grounded)continue;
      const forward=b.vx*sn-b.vz*cs;
      const impulse=Math.min(5.2*dt,Math.max(0,7.5-forward));
      b.vx+=sn*impulse;b.vz-=cs*impulse;
    }else if(d.kind==='geyser'){
      if(dx*dx+dz*dz>d.r*d.r || height>RADIUS+.12 || time<(b.deviceUntil||0))continue;
      b.vy=5.4;b.vx+=1.6*sn;b.vz-=1.6*cs;b.grounded=false;b.support=null;b.deviceUntil=time+.8;
      return SOUNDS.device;
    }else if(d.kind==='portal'){
      if(time<(b.deviceUntil||0) || Math.abs(along)>.12 || Math.hypot(across,height-d.r)>d.r-.04)continue;
      const exit=h.devices.find(other=>other!==d&&other.kind==='portal'&&other.pair===d.pair);
      if(!exit)continue;
      const speed=Math.max(2,Math.hypot(b.vx,b.vz)),x=Math.sin(exit.angle),z=-Math.cos(exit.angle);
      b.x=exit.x+x*.42;b.z=exit.z+z*.42;b.y=surfaceAt(h,b.x,b.z).height+Math.max(RADIUS,height);
      b.vx=x*speed;b.vz=z*speed;b.vy=Math.max(b.vy,0);b.support=null;
      b.warps=(b.warps||0)+1;b.deviceUntil=time+.5;
      return SOUNDS.device;
    }
  }
  return 0;
}

function moveBall(s, player, h, dt, poses) {
  const b=s.balls[player];
  const wasGrounded=b.grounded, previousY=b.y;
  b.grounded=false; b.support=null; b.elapsed+=dt;
  if (wasGrounded) {
    const speed=Math.hypot(b.vx,b.vy,b.vz);
    const drag=speed?Math.max(0,1-(.88+.105*speed)*dt/speed):0;
    const yaw=b.spin*.085*dt, cs=Math.cos(yaw), sn=Math.sin(yaw), x=b.vx;
    b.vx=(x*cs-b.vz*sn)*drag; b.vz=(x*sn+b.vz*cs)*drag; b.vy*=drag;
    b.spin*=Math.exp(-1.35*dt);
  }
  b.vy-=GRAVITY*dt;
  b.x+=b.vx*dt; b.y+=b.vy*dt; b.z+=b.vz*dt;
  const edge=ringContact(h.boundary,b.x,b.z);
  const cx=b.x-h.cup[0], cz=b.z-h.cup[1], radial=Math.hypot(cx,cz);
  const outer=CUP_RADIUS+LIP_RADIUS;
  const atCup=radial<outer, top=atCup?cupHeight(h):0;
  const pool=poolContact(h,b.x,b.z);
  const channel=channelAt(h,b.z);
  // Reaching the cup's horizontal coordinates below an elevated deck cannot
  // score. Once a ball passes through its mouth, keep the bore open to the floor.
  const cupOpen=atCup && !channel && (b.enteredCup || previousY>=top-LIP_RADIUS);
  b.enteredCup=!!cupOpen;
  let sound=0;
  if(channel){
    if(edge.inside)sound|=channelContact(b,h,channel);
  }else if (cupOpen) {
    const y=b.y-top, ux=radial?cx/radial:1, uz=radial?cz/radial:0;
    if (y>-LIP_RADIUS) {
      // Quarter-torus joining horizontal turf to the vertical inner wall.
      const dr=radial-outer, dy=y+LIP_RADIUS, d=Math.hypot(dr,dy)||1e-9;
      const ny=dy/d;
      if (contact(b,ux*dr/d,ny,uz*dr/d,RADIUS+LIP_RADIUS-d,.31)) b.grounded=ny>.35;
    } else {
      contact(b,-ux,0,-uz,radial+RADIUS-CUP_RADIUS,.38);
      if (y<=-CUP_DEPTH+RADIUS) {
        b.y=top-CUP_DEPTH+RADIUS;
        finish(s,player,true);
        return SOUNDS.cup;
      }
    }
  } else if (pool) {
    if(pool.depth<RADIUS){
      const g=surfaceAt(h,b.x,b.z);
      sound|=prism(b,pool.depth,pool.nx,pool.nz,g.height,g);
    }
  } else if (edge.inside) groundContact(b,surfaceAt(h,b.x,b.z));

  sound|=platformContacts(b,h,cupOpen,top);

  if (!channel && edge.dist < RADIUS+RAIL_WIDTH) {
    const signed=edge.inside?edge.dist:-edge.dist;
    const inner=signed>=-RAIL_WIDTH/2;
    const g=surfaceAt(h,edge.qx,edge.qz);
    const side=inner?-1:1;
    sound|=prism(b,inner?signed:-RAIL_WIDTH-signed,edge.nx*side,edge.nz*side,g.height+RAIL_HEIGHT,g);
  }
  for (const o of h.obstacles) {
    const [x,z]=closestOnSegment(b.x,b.z,o.a,o.b), dx=b.x-x, dz=b.z-z, d=Math.hypot(dx,dz);
    if (d>o.r+RADIUS) continue;
    const g=surfaceAt(h,b.x,b.z);
    const nx=d?dx/d:1,nz=d?dz/d:0,approach=b.vx*nx+b.vz*nz;
    const hit=prism(b,d-o.r,nx,nz,g.height+o.height,g);
    sound|=hit;
    if(hit && o.kind==='drum' && approach<-.18){
      const kick=Math.min(3.6,1.7-.22*approach);
      b.vx+=nx*kick;b.vz+=nz*kick;sound|=SOUNDS.device;
    }
  }
  for(const tube of h.tubes||[]){
    const wall=tubeContact(tube,b,RADIUS);
    if(!wall)continue;
    const {nx,ny,nz,depth}=wall,approach=b.vx*nx+b.vy*ny+b.vz*nz;
    contact(b,nx,ny,nz,depth,.28);
    if(ny>.48 && approach<.13){b.grounded=true;b.support=[nx,ny,nz];}
    if(approach<-.8 && ny<.6)sound|=SOUNDS.rail;
  }
  for(let i=0;i<poses.length;i++)sound|=sweptPaddle(b,h.movers[i],poses[i],h);
  if(!channel)sound|=devices(b,h,s.time,dt);
  const splashed=(channel&&b.y-RADIUS<=-1.30)||(pool&&b.y-RADIUS<=surfaceAt(h,b.x,b.z).height-POOL_DEPTH);
  if (splashed || b.y < -2 || b.elapsed > 35 || (!edge.inside && b.grounded && Math.hypot(b.vx,b.vy,b.vz)<.04)) {
    [b.x,b.y,b.z]=b.lie;
    b.recovered=splashed?'water':true; b.grounded=true; b.support=null; finish(s,player,false);
    return sound|SOUNDS.recovery;
  }
  if (!channel && !cupOpen && b.grounded && Math.hypot(b.vx,b.vy,b.vz)<.038) {
    // Allow a ball climbing a steep bank to roll back. A ball pinned against
    // a downhill obstacle instead stays slow across many consecutive steps.
    const ground=surfaceAt(h,b.x,b.z);
    const grade=b.support?Math.hypot(b.support[0],b.support[2])/b.support[1]:Math.hypot(ground.dx,ground.dz);
    b.stillTime+=dt;
    if (GRAVITY*grade/Math.hypot(1,grade)<1.05 || b.stillTime>.45) finish(s,player,false);
  } else b.stillTime=0;
  return sound;
}

export function step(s,h,dt=STEP) {
  if(s.phase!=='play')return 0;
  s.time+=dt;
  const poses=(h.movers||[]).map(m=>moverPose(m,s.time));
  let sound=0;
  for (let i=0;i<s.count;i++) {
    const b=s.balls[i];
    if(b.phase==='moving'){sound|=moveBall(s,i,h,dt,poses);continue;}
    if(b.phase!=='ready'||!poses.length)continue;
    // A waiting ball can be swept away. Preserve the shot count and previous lie.
    const x=b.x,z=b.z;
    for(let j=0;j<poses.length;j++)sound|=sweptPaddle(b,h.movers[j],poses[j],h);
    if(Math.hypot(b.x-x,b.z-z,b.vx,b.vz)>.001){
      b.phase='moving';b.elapsed=b.stillTime=0;b.recovered=false;s.serial++;
    }
  }
  return sound;
}
