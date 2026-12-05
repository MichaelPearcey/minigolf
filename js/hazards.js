// Motion is evaluated from the host's hole clock, including between swings.
export function moverPose(m,time) {
  const phase=m.phase+time*m.rate;
  if(m.mode==='spin'){
    return {x:m.x,z:m.z,angle:m.angle+phase,vx:0,vz:0,omega:m.rate};
  }
  const x=-Math.sin(m.angle),z=Math.cos(m.angle);
  const offset=m.amplitude*Math.sin(phase),speed=m.amplitude*m.rate*Math.cos(phase);
  return {x:m.x+x*offset,z:m.z+z*offset,angle:m.angle,vx:x*speed,vz:z*speed,omega:0};
}

const tubeSegments=new WeakMap();
export const TUBE_WALL=.045;

export const POOL_DEPTH=.28;
const poolCorner=g=>Math.min(.18,g.width*.25,(g.end-g.start)*.25);
export function poolContact(h,x,z){
  for(const r of h.ramps||[]){
    const g=r.jumpGap;if(!g)continue;
    const c=Math.cos(r.angle),s=Math.sin(r.angle),dx=x-r.x,dz=z-r.z;
    const forward=dx*s-dz*c,across=dx*c+dz*s,radius=poolCorner(g);
    const a=Math.abs(across)-g.width/2+radius,b=Math.abs(forward-(g.start+g.end)/2)-(g.end-g.start)/2+radius;
    const corner=Math.hypot(Math.max(a,0),Math.max(b,0));
    const depth=radius-Math.min(Math.max(a,b),0)-corner;
    if(depth<=0)continue;
    // Normal into the opening from its nearest bank, including the curved corners.
    const side=-Math.sign(across)*(corner?Math.max(a,0)/corner:Number(a>=b));
    const along=-Math.sign(forward-(g.start+g.end)/2)*(corner?Math.max(b,0)/corner:Number(b>a));
    return {depth,nx:c*side+s*along,nz:s*side-c*along};
  }
  return null;
}
export const jumpGapAt=(h,x,z)=>!!poolContact(h,x,z);

export function poolOutline(r){
  const g=r.jumpGap,rad=poolCorner(g),w=g.width/2-rad;
  const c=Math.cos(r.angle),s=Math.sin(r.angle),ring=[];
  for(const [k,[u,v]] of [[w,g.end-rad],[-w,g.end-rad],[-w,g.start+rad],[w,g.start+rad]].entries()){
    for(let i=0;i<=6;i++){
      const a=(k+i/6)*Math.PI/2;
      const across=u+rad*Math.cos(a),forward=v+rad*Math.sin(a);
      ring.push([r.x+c*across+s*forward,r.z+s*across-c*forward]);
    }
  }
  return ring;
}

function geometry(tube) {
  let data=tubeSegments.get(tube);
  if(data)return data;
  const segments=[];
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
  for(let i=0;i<tube.points.length;i++){
    const [x,y,z]=tube.points[i];
    minX=Math.min(minX,x);maxX=Math.max(maxX,x);minZ=Math.min(minZ,z);maxZ=Math.max(maxZ,z);
    if(i+1===tube.points.length)break;
    const end=tube.points[i+1],dx=end[0]-x,dy=end[1]-y,dz=end[2]-z,length=Math.hypot(dx,dy,dz);
    if(length>0)segments.push({x,y,z,dx:dx/length,dy:dy/length,dz:dz/length,length});
  }
  data={segments,minX,maxX,minZ,maxZ};tubeSegments.set(tube,data);return data;
}

// Signed distance to the hollow wall, including its two annular end faces.
// Inside the bore the contact normal points towards the centreline. Outside
// either mouth it also has an axial component so just clipping the rim deflects a putt.
export function tubeContact(tube,ball,radius) {
  const {segments,minX,maxX,minZ,maxZ}=geometry(tube),reach=tube.radius+TUBE_WALL+radius;
  if(ball.x<minX-reach||ball.x>maxX+reach||ball.z<minZ-reach||ball.z>maxZ+reach)return null;
  let best=Infinity,segment,u,rx,ry,rz;
  for(const seg of segments){
    const x=ball.x-seg.x,y=ball.y-seg.y,z=ball.z-seg.z;
    const along=x*seg.dx+y*seg.dy+z*seg.dz;
    const t=Math.max(0,Math.min(seg.length,along));
    const dx=x-seg.dx*t,dy=y-seg.dy*t,dz=z-seg.dz*t,dist=dx*dx+dy*dy+dz*dz;
    if(dist<best){best=dist;segment=seg;u=along;rx=dx;ry=dy;rz=dz;}
  }
  if(!segment||best>reach*reach)return null;
  let axial=0;
  if(segment===segments[0] && u<0)axial=u;
  if(segment===segments.at(-1) && u>segment.length)axial=u-segment.length;
  rx-=axial*segment.dx;ry-=axial*segment.dy;rz-=axial*segment.dz;
  const radial=Math.hypot(rx,ry,rz);
  if(radial<1e-8)return null;
  const inner=radial-tube.radius<TUBE_WALL/2;
  const side=inner?tube.radius-radial:radial-tube.radius-TUBE_WALL;
  const gap=axial?Math.hypot(axial,Math.max(side,0)):side;
  if(gap>radius)return null;
  const normalScale=(inner?-1:1)*(axial?Math.max(side,0)/gap:1)/radial;
  const axialScale=axial?axial/gap:0;
  return {nx:rx*normalScale+segment.dx*axialScale,ny:ry*normalScale+segment.dy*axialScale,
    nz:rz*normalScale+segment.dz*axialScale,depth:radius-gap};
}
