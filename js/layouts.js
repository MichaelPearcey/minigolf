export const HOLE_COUNT = 18;

// Cross-sections run from the tee (positive z) to the cup (negative z).
// Five stations describe the *family* of a hole. Every visit draws its own
// length, widths, station positions, handedness, banks, pins and stonework.
const FAMILIES = [
  {names:['Palm Strand','Sunrise Strand','Shell Beach'], bend:[0,.03,0,-.05,0], widths:[1.04,.94,.85,1.04,1.13], stones:'open', label:'Open fairway'},
  {names:['Crescent Cove','Moonlit Cove','Coral Crescent'], bend:[-.58,.2,1,.42,-.55], widths:[.92,.86,.93,1.1,1.17], stones:'bank', label:'Sweeping bend'},
  {names:['Mango Elbow','Pelican Bend','Mangrove Bend'], bend:[-.88,-.96,-.4,.86,.98], widths:[1,.84,1.03,.92,1.04], stones:'bank', label:'Dogleg bank'},
  {names:['Tidal Weave','Seagrass Weave','Turtle Run'], bend:[-.22,.92,.03,-.98,.23], widths:[1.05,.84,.96,.85,1.08], stones:'slalom', label:'Slalom stones'},
  {names:['Pearl Narrows','Sandglass','Needle Cay'], bend:[.25,-.3,-.45,.12,.48], widths:[1.15,1.03,.58,1.1,1.18], stones:'post', label:'Narrow neck'},
  {names:['Reef Gate','Coral Gate','Harbour Gate'], bend:[-.58,-.4,.02,.46,.6], widths:[.91,1.08,1.22,.91,1.12], stones:'gate', label:'Split gate'},
  {names:['Castaway Key','Lighthouse Key','Gull Island'], bend:[.15,.39,-.09,-.43,-.16], widths:[.86,.94,1.33,1.08,1.05], stones:'island', label:'Divided fairway'},
  {names:['Conch Pocket','Lagoon Pocket','Starfish Bay'], bend:[-.83,-.78,-.59,.02,1.04], widths:[.84,.79,.97,1.25,1.17], stones:'post', label:'Offset green'},
  {names:['Foam Break','Tamarind Drift','Breaker Bay'], bend:[.83,.38,-.89,-.31,.76], widths:[1.11,.76,1.18,.72,1.03], stones:'slalom', label:'Double bend'}
];

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
const between = (random, min, max) => min + random() * (max - min);
function shuffled(values, random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i],result[j]] = [result[j],result[i]];
  }
  return result;
}

function makeStrip(family, index, random) {
  const half = index === 0 ? between(random,3.65,4.65) : between(random,4.05,5.8);
  const width = between(random,1.68,2.35);
  const bend = between(random,.98,1.72) * (random() < .5 ? -1 : 1);
  const stations = [0,between(random,.17,.29),between(random,.42,.58),between(random,.70,.83),1];
  const centers = family.bend.map(x => x * bend + between(random,-.25,.25));
  const widths = family.widths.map(w => Math.max(1.15,w * width + between(random,-.18,.18)));
  // Different widths on the two sides produce bays and shoulders. Interpolation
  // is monotone between stations, so even the tightest S cannot cross itself.
  const shoulders = widths.map(() => between(random,-.29,.29));
  function cross(t) {
    let i = 0;
    while (i < stations.length-2 && t > stations[i+1]) i++;
    const u = (t-stations[i])/(stations[i+1]-stations[i]);
    const f = .5-.5*Math.cos(Math.PI*u);
    const mix = values => values[i] + f*(values[i+1]-values[i]);
    return {x:mix(centers), z:half*(1-2*t), w:mix(widths), offset:mix(shoulders)};
  }
  const point = (t, across) => {
    const {x,z,w,offset} = cross(t);
    return [x+across*w+Math.abs(across)*offset,z];
  };
  const boundary = [];
  function cap(t, depth, startAngle) {
    const {x,z,w,offset} = cross(t);
    for (let j=1;j<24;j++) {
      const angle = startAngle + j*Math.PI/24;
      boundary.push([x+offset+w*Math.cos(angle),z+depth*Math.sin(angle)]);
    }
  }
  for (let i=0;i<=48;i++) boundary.push(point(i/48,-1));
  cap(1,between(random,1.15,1.73),Math.PI);
  for (let i=48;i>=0;i--) boundary.push(point(i/48,1));
  cap(0,between(random,1.04,1.57),0);
  return {boundary,point,cross};
}

function distanceToSegment(x, z, a, b) {
  const dx = b[0]-a[0], dz = b[1]-a[1];
  const f = Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz || 1)));
  return Math.hypot(x-a[0]-dx*f,z-a[1]-dz*f);
}

function segmentDistance(a,b,c,d) {
  const side = (p,q,r) => (q[0]-p[0])*(r[1]-p[1]) - (q[1]-p[1])*(r[0]-p[0]);
  if (side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0) return 0;
  return Math.min(distanceToSegment(...a,c,d),distanceToSegment(...b,c,d),
    distanceToSegment(...c,a,b),distanceToSegment(...d,a,b));
}

function placeStones(h,strip,kind,index,random) {
  const sign = random()<.5 ? -1 : 1;
  function stone(t0,x0,t1,x1,r) {
    const height = between(random,.29,.65);
    const normalZ = between(random,-.026,.026);
    // Keep a continuous ball-width passage along *both* banks and between
    // every pair of stones. Test the whole capsule, including diagonal tips.
    for (const inset of [1,.89,.78]) {
      const a=strip.point(t0+normalZ,x0*sign*inset), b=strip.point(t1+normalZ,x1*sign*inset);
      if ([h.tee,h.cup].some(p=>distanceToSegment(...p,a,b)<1.22+r)) continue;
      if (h.boundary.some((p,i)=>segmentDistance(a,b,p,h.boundary[(i+1)%h.boundary.length])<r+.46)) continue;
      if (h.obstacles.some(o=>segmentDistance(a,b,o.a,o.b)<r+o.r+.51)) continue;
      h.obstacles.push({a,b,r,height});
      return;
    }
  }
  const slide = between(random,-.055,.055);
  switch (kind) {
    case 'bank':
      stone(.35+slide,-.58,.51+slide,.09,between(random,.24,.34));
      if(index>=9)stone(.7,.42,.73,.53,.23);
      break;
    case 'slalom':
      stone(.30+slide,-.53,.34+slide,.04,.28);
      stone(.61+slide,.58,.64+slide,.0,.29);
      if(index>=9)stone(.78,-.4,.80,-.23,.22);
      break;
    case 'gate':
      stone(.49+slide,-.63,.52+slide,-.34,.26);
      stone(.49+slide,.63,.52+slide,.34,.26);
      break;
    case 'island':
      stone(.40+slide,-.08,.60+slide,.09,between(random,.34,.47));
      break;
    case 'post':
      stone(.68+slide,-.43,.72+slide,-.15,between(random,.23,.34));
      break;
    case 'open':
      if(index>=9)stone(.49,-.41,.58,.18,.3);
      break;
  }
}

// Wider greens can carry a gate or central island on their return visit. A
// narrower family gets a post or alternating banks with room for a bank shot.
const SECOND_VISIT = {open:'bank',bank:'slalom',slalom:'bank',post:'bank',gate:'island',island:'gate'};
const STONE_LABELS = {bank:'Angled bumper',slalom:'Slalom stones',post:'Stone post',gate:'Split gate',island:'Divided fairway'};

function makeTerrain(h,strip,kind,index,random) {
  if (index===0 || (index<9 && kind==='gate') || random()<.24) return [];
  const bank = strip.cross(between(random,.40,.60));
  const x = bank.x + between(random,-.72,.72)*bank.w;
  const angle = between(random,-.30,.30), cos = Math.cos(angle), sin = Math.sin(angle);
  const rx = between(random,2.05,3.55);
  // The complete rotated patch stops short of each pin, leaving level pads.
  const zLimit = Math.min(Math.abs(h.tee[1]-bank.z),Math.abs(h.cup[1]-bank.z))-1.32;
  const rz = Math.min(between(random,1.85,3.35),Math.sqrt(Math.max(0,zLimit*zLimit-(rx*sin)**2))/cos);
  if(rz<1.5)return [];
  return [{x,z:bank.z,rx,rz,cos,sin,rise:between(random,.19,index<9?.31:.48)}];
}

// Compact polynomial mounds have continuous height, slope and curvature
// where they meet the flat turf. dx and dz are derivatives in world metres.
export const rampLip = r => r.length - Math.min(.48,r.length*.14);
const smooth = t => t*t*(3-2*t);
const smoothSlope = t => 6*t*(1-t);

export function rampSurface(r,x,z) {
  const sn=Math.sin(r.angle), cs=Math.cos(r.angle), ox=x-r.x, oz=z-r.z;
  const forward=ox*sn-oz*cs, side=ox*cs+oz*sn, half=r.width*.5;
  if(forward<=0 || forward>=r.length || Math.abs(side)>=half) return {height:0,dx:0,dz:0};
  const lip=rampLip(r);
  let y, along;
  if(forward<=lip) {
    const t=forward/lip;
    y=r.rise*t*t;
    along=2*r.rise*t/lip;
  } else {
    // A short Hermite return joins the launch face with continuous slope.
    // A brisk ball retains its uphill velocity as support falls away.
    const tail=r.length-lip, t=(forward-lip)/tail, m=2*r.rise/lip;
    y=r.rise*(1-smooth(t))+tail*m*t*(1-t)**2;
    along=-r.rise*smoothSlope(t)/tail+m*(1-t)*(1-3*t);
  }
  const edge=Math.min(.36,r.width*.18);
  const w=Math.min(1,(half-Math.abs(side))/edge);
  const weight=smooth(w), across=-Math.sign(side)*smoothSlope(w)*y/edge;
  return {height:y*weight,dx:along*weight*sn+across*cs,dz:-along*weight*cs+across*sn};
}

export function surfaceAt(h,x,z) {
  let height=0, dx=0, dz=0;
  for(const p of h.terrain ?? []) {
    const ox=x-p.x, oz=z-p.z;
    const u=(ox*p.cos+oz*p.sin)/p.rx, v=(-ox*p.sin+oz*p.cos)/p.rz;
    const distance=u*u+v*v;
    if(p.flat && distance<=p.flat) {height+=p.rise;continue;}
    if(p.flat && distance<1) {
      const t=(1-distance)/(1-p.flat);
      height+=p.rise*smooth(t);
      const slope=-2*p.rise*smoothSlope(t)/(1-p.flat);
      dx+=slope*(u*p.cos/p.rx-v*p.sin/p.rz);
      dz+=slope*(u*p.sin/p.rx+v*p.cos/p.rz);
      continue;
    }
    const q=1-distance;
    if(q<=0) continue;
    height+=p.rise*q*q*q;
    const slope=-6*p.rise*q*q;
    dx+=slope*(u*p.cos/p.rx-v*p.sin/p.rz);
    dz+=slope*(u*p.sin/p.rx+v*p.cos/p.rz);
  }
  for(const r of h.ramps ?? []) {
    const rise=rampSurface(r,x,z);
    height+=rise.height; dx+=rise.dx; dz+=rise.dz;
  }
  return {height,dx,dz};
}

export function generateClassicCourse(seed) {
  const random = seeded(seed);
  const names = FAMILIES.map(f=>shuffled(f.names,random));
  const front = [FAMILIES[0],...shuffled(FAMILIES.slice(1),random)];
  const back = shuffled(FAMILIES,random);
  if (front.at(-1)===back[0]) [back[0],back[1]]=[back[1],back[0]];
  return [...front,...back].map((family,index)=>{
    const strip=makeStrip(family,index,random);
    const t0=between(random,.012,.036), t1=between(random,.967,.988);
    const h = {
      name:names[FAMILIES.indexOf(family)].pop(),
      par:2, description:family.label,
      tee:strip.point(t0,between(random,-.27,.27)),
      cup:strip.point(t1,between(random,-.33,.33)),
      boundary:strip.boundary, obstacles:[], terrain:[]
    };
    const kind=index>=9 && random()<.65 ? SECOND_VISIT[family.stones] : family.stones;
    placeStones(h,strip,kind,index,random);
    h.terrain=makeTerrain(h,strip,kind,index,random);
    if (kind!==family.stones) h.description=STONE_LABELS[kind];
    if (kind==='open' && h.obstacles.length) h.description='Angled bumper';
    if (kind==='slalom' && h.obstacles.length===1) h.description='Angled bumper';
    if (!h.obstacles.length && kind!=='open') h.description='Open bend';
    if (index>0) h.par=h.obstacles.length>=3 || (kind==='slalom' && h.terrain.length) ? 4 : 3;
    return h;
  });
}

// Each half has its own shuffled itinerary. Slots keep the obstacle mix
// guaranteed while the previous generator supplies the underlying silhouettes.
const FRONT = [['water'],['tube'],['spin'],['slide'],['ramp','slide'],['tube'],['spin'],[]];
const BACK = [['tube','slide'],['water','spin'],['tube','ramp'],['slide'],['water'],['tube'],['spin'],['ramp','slide'],['tube','spin']];
const FEATURE_NAMES = {water:'Water jump',ramp:'Launch ramp',tube:'Reef tube',spin:'Spinner',slide:'Sliding gate'};
const cap = (x,lo,hi) => Math.max(lo,Math.min(hi,x));

function banksAt(h,z) {
  let left=Infinity,right=-Infinity;
  for(let i=0,j=h.boundary.length-1;i<h.boundary.length;j=i++) {
    const a=h.boundary[j], b=h.boundary[i];
    if((a[1]>z)===(b[1]>z))continue;
    const x=a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]);
    left=Math.min(left,x);right=Math.max(right,x);
  }
  return [left,right];
}
function laneAt(h,t,side) {
  const z=h.tee[1]+(h.cup[1]-h.tee[1])*t, [left,right]=banksAt(h,z);
  return [left+(right-left)*(1+side)*.5,z];
}
function footprintAt(a,b,r) { return {a,b,r}; }
function overlap(a,b,gap) {
  const clearance=a.r+b.r+gap;
  if(Math.max(a.a[0],a.b[0])+clearance<Math.min(b.a[0],b.b[0]) ||
    Math.max(b.a[0],b.b[0])+clearance<Math.min(a.a[0],a.b[0]) ||
    Math.max(a.a[1],a.b[1])+clearance<Math.min(b.a[1],b.b[1]) ||
    Math.max(b.a[1],b.b[1])+clearance<Math.min(a.a[1],a.b[1])) return false;
  return segmentDistance(a.a,a.b,b.a,b.b)<clearance;
}
function fits(h,pieces,occupied,edges) {
  for(const p of pieces) {
    for(const pin of [h.tee,h.cup])if(distanceToSegment(...pin,p.a,p.b)<1.35+p.r)return false;
    if(edges.some(edge=>overlap(p,edge,.50)) || occupied.some(other=>overlap(p,other,.55)))return false;
    const [left,right]=banksAt(h,p.a[1]);
    if(p.a[0]<left || p.a[0]>right)return false;
  }
  return true;
}
function resampleTube(source) {
  const lengths=[0];
  for(let i=1;i<source.length;i++)
    lengths.push(lengths[i-1]+Math.hypot(...source[i].map((n,k)=>n-source[i-1][k])));
  const total=lengths.at(-1), segments=Math.ceil(total/.24), points=[];
  let i=1;
  for(let j=0;j<=segments;j++){
    const d=j*total/segments;
    while(i<source.length-1 && lengths[i]<d)i++;
    const t=cap((d-lengths[i-1])/(lengths[i]-lengths[i-1]),0,1);
    points.push(source[i-1].map((n,k)=>n+(source[i][k]-n)*t));
  }
  return points;
}

function proposeFeature(kind,h,t,side,size,index,random) {
  const p=laneAt(h,t,side), before=laneAt(h,t-.06,side), after=laneAt(h,t+.06,side);
  const heading=Math.atan2(after[0]-before[0],before[1]-after[1]);
  const angle=cap(heading+between(random,-.11,.11),-1.05,1.05), sn=Math.sin(angle), cs=Math.cos(angle);
  const at=(u,v=0)=>[p[0]+u*sn+v*cs,p[1]-u*cs+v*sn];
  if(kind==='spin' || kind==='slide') {
    const half=between(random,.64,index<9?.96:1.36)*size, r=between(random,.15,.21);
    const mover={mode:kind,x:p[0],z:p[1],angle:angle+between(random,-.65,.65),half,r,
      height:between(random,.36,.61),amplitude:kind==='spin'?0:between(random,.64,1.08)*size,
      rate:between(random,.58,1.27)*(random()<.5?-1:1),phase:random()*Math.PI*2};
    // This disc encloses the capsule at every possible rotation/translation.
    const swept=kind==='spin'?half:Math.hypot(half,mover.amplitude);
    return {list:'movers',value:mover,pieces:[footprintAt(p,p,swept+r)]};
  }
  if(kind==='ramp' || kind==='water') {
    const length=between(random,2.85,index<9?3.55:4.3)*size;
    const width=between(random,1.50,2.20)*size, rise=between(random,.59,index<9?.86:1.08)*size;
    const [x,z]=at(-length*.5);
    const ramp={x,z,angle,length,width,rise};
    if(kind==='water')ramp.jumpGap={start:length+.04,end:length+between(random,.86,1.13),width:width*.78};
    return {list:'ramps',value:ramp,
      pieces:[footprintAt(at(-length*.5-.68),at(length*.5+(ramp.jumpGap?1.75:1.18)),width*.5)]};
  }
  const length=Math.max(4.25,between(random,4.75,index<9?5.85:7.25)*size);
  const radius=between(random,.52,.66), bend=between(random,.45,index<9?.85:1.18)*(random()<.5?-1:1);
  const rise=between(random,.26,.44);
  const floorPad=.84, supportRadius=1.72, source=[];
  for(let i=0;i<=64;i++) {
    const u=i/64, offset=bend*Math.sin(Math.PI*u)**2;
    const [x,z]=at((u-.5)*length,offset);
    const descent=cap((u*length-floorPad)/(length-2*floorPad),0,1);
    source.push([x,radius+rise*(1-smooth(descent)),z]);
  }
  // Flush, level entry on a small raised approach and a gentle downhill run
  // to the flush, level exit. The footing drops away faster than the pipe.
  const points=resampleTube(source), first=points[0], start=[first[0],first[2]];
  const shelf={x:start[0],z:start[1],rx:supportRadius,rz:supportRadius,cos:1,sin:0,
    rise,flat:(floorPad/supportRadius)**2};
  const pieces=[footprintAt(start,start,supportRadius)];
  for(let i=1;i<points.length;i++)pieces.push(footprintAt(
    [points[i-1][0],points[i-1][2]],[points[i][0],points[i][2]],radius+.12));
  return {list:'tubes',value:{points,radius},shelf,pieces};
}

function placeFeature(h,kind,preferred,index,random,occupied,edges) {
  // Try the assigned lane first, then the open side and ordered fallbacks.
  const sign=random()<.5?-1:1;
  const stations=[preferred,preferred+.075,preferred-.075,.48,.63,.36,.72,.27,.56,.43];
  for(const size of [1,.87])for(const t of stations)for(const side of [sign*.28,-sign*.28,0]) {
    const f=proposeFeature(kind,h,cap(t,.21,.79),side,size,index,random);
    if(!fits(h,f.pieces,occupied,edges))continue;
    addFeature(h,f,occupied);
    return true;
  }
  return false;
}

function addFeature(h,feature,occupied) {
  h[feature.list].push(feature.value);
  if(feature.shelf)h.terrain.push(feature.shelf);
  occupied.push(...feature.pieces);
}

function fairwayEdges(h) {
  return h.boundary.map((a,i)=>footprintAt(a,h.boundary[(i+1)%h.boundary.length],0));
}

function arrangeFeatures(h,kinds,index,random) {
  const occupied=[];
  let edges=fairwayEdges(h);
  for(const [i,kind] of kinds.entries()) {
    const station=kinds.length>1?(i===0?.32:.70):between(random,.33,.65);
    if(placeFeature(h,kind,station,index,random,occupied,edges))continue;
    // A very narrow bend can reject a scheduled combination. Give this hole
    // two spacious straight lanes so its nine always retains the whole mix.
    const length=Math.max(20,h.tee[1]-h.cup[1]), half=length*.5;
    h.tee=[0,half];h.cup=[0,-half];
    h.boundary=[];
    for(let k=0;k<=48;k++) {
      const a=Math.PI+k*Math.PI/48;
      h.boundary.push([6.8*Math.cos(a),-half+1.8*Math.sin(a)]);
    }
    for(let k=0;k<=48;k++) {
      const a=k*Math.PI/48;
      h.boundary.push([6.8*Math.cos(a),half+1.8*Math.sin(a)]);
    }
    h.ramps=[];h.tubes=[];h.movers=[];h.terrain=[];
    occupied.length=0;
    for(const [j,required] of kinds.entries()) {
      const feature=proposeFeature(required,h,j===0?.35:.69,j===0?-.36:.36,.87,index,random);
      addFeature(h,feature,occupied);
    }
    edges=fairwayEdges(h);
    break;
  }
  return {occupied,edges};
}

function placeUndulations(h,index,random,avoid) {
  const target=index<5?1:index<10?2:3;
  let added=0;
  for(let i=0;i<26 && added<target;i++){
    const side=i%2?.32:-.39;
    const [x,z]=laneAt(h,between(random,.15,.85),side);
    const rz=Math.min(between(random,2.4,index<9?4.1:5.4),
      Math.abs(h.tee[1]-z)-1.38,Math.abs(h.cup[1]-z)-1.38);
    if(rz<1.7)continue;
    const rx=between(random,2.5,index<9?3.95:5.4);
    const shape={x,z,rx,rz,cos:1,sin:0,rise:between(random,index<9?.46:.85,index<9?1.06:1.7)};
    // Keep the pipe unobstructed, landing areas clear and moving bases level.
    // Test in the ellipse's coordinates rather than over-reserving a circle.
    const touches=avoid.some(p=>{
      const a=[(p.a[0]-x)/rx,(p.a[1]-z)/rz], b=[(p.b[0]-x)/rx,(p.b[1]-z)/rz];
      return distanceToSegment(0,0,a,b)<1+(p.r+.08)/Math.min(rx,rz);
    });
    if(touches || h.terrain.some(other=>Math.hypot((other.x-x)/rx,(other.z-z)/rz)<1.13))continue;
    h.terrain.push(shape);added++;
  }
}

export function generateCourse(seed) {
  const classic=generateClassicCourse(seed), random=seeded((seed^0x5db1783f)>>>0);
  const plan=[[],...shuffled(FRONT,random),...shuffled(BACK,random)];
  return classic.map((old,index)=>{
    if(index===0)return {...old,ramps:[],tubes:[],movers:[]};
    const length=index<9?between(random,13.9,15.8)+.83*(index-1)
      : between(random,20.1,23.1)+1.09*(index-9);
    const sz=length/(old.tee[1]-old.cup[1]), sx=between(random,1.65,1.99)+index*.018;
    const scale=([x,z])=>[x*sx,z*sz];
    const h={name:old.name,description:'',par:3,tee:scale(old.tee),cup:scale(old.cup),
      boundary:old.boundary.map(scale),obstacles:[],ramps:[],tubes:[],movers:[],terrain:[]};
    const features=plan[index], {occupied,edges}=arrangeFeatures(h,features,index,random);
    placeUndulations(h,index,random,occupied);
    for(const rock of old.obstacles) {
      const o={a:scale(rock.a),b:scale(rock.b),r:rock.r*1.18,height:rock.height*1.2};
      if(!fits(h,[o],occupied,edges))continue;
      h.obstacles.push(o);occupied.push(o);
    }
    h.description=features.length?features.map(kind=>FEATURE_NAMES[kind]).join(' + ')
      : h.terrain.length?'Rolling fairway':h.obstacles.length?'Stone fairway':'Open fairway';
    const distance=h.tee[1]-h.cup[1];
    h.par=distance>26 || (distance>21 && features.length>1)?5:distance>17 || features.length>1?4:3;
    return h;
  });
}
