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
  for(const c of h.crossings ?? [])if(z<=c.farZ)height+=c.rise;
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
    if(r.base>0)continue;
    const rise=rampSurface(r,x,z);
    height+=rise.height; dx+=rise.dx; dz+=rise.dz;
  }
  return {height,dx,dz};
}

export function generateClassicCourse(seed,count=HOLE_COUNT) {
  const random = seeded(seed);
  const names = FAMILIES.map(f=>shuffled(f.names,random));
  const front = [FAMILIES[0],...shuffled(FAMILIES.slice(1),random)];
  const back = shuffled(FAMILIES,random);
  if (front.at(-1)===back[0]) [back[0],back[1]]=[back[1],back[0]];
  return [...front,...back].slice(0,count).map((family,index)=>{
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

export function generateAdventureCourse(seed) {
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

const EXPEDITION_NAMES = {
  harbor:['Beacon Sound','Chandlers Reach','Lantern Wharf','Brasswater Quay','Pelican Pier','Pilots Passage','Tideglass Dock','Spinnaker Bay','Mariner Steps'],
  ruins:['Sunstone Court','Orchid Aqueduct','Serpent Stair','Moonwell Crossing','Terrace of Echoes','Kings Causeway','Emerald Arcade','Temple of Rain','The Hanging Gardens'],
  volcano:['Ember Caldera','Cinder Run','Obsidian Reach','Sulphur Springs','Fireglass Rift','Basalt Crown','The Lava Flume','Copper Crater','Ashfall Steps']
};

// Longitudinal samples describe alternating bends, turning basins and narrows.
// The wider lobes give each turn a different bank-shot angle.
const COASTLINES = [
  [[-.7,-.6,.15,.95,.9,.15,-.2],[.83,.9,1,1.44,.82,.88,1.2]],
  [[.2,1,.55,-.52,-1,-.12,.82],[1.21,.80,1.3,.82,1.22,.85,1.03]],
  [[-.9,-.98,-.71,.06,.90,.92,.82],[.95,1.38,.85,.82,.88,1.32,1.08]],
  [[-.5,.45,.88,-.44,-.91,.55,.18],[.94,1.35,.81,1.22,.91,.88,1.18]],
  [[.93,.5,-.62,-1,-.5,.32,.87],[1.12,.80,1.14,1.45,.83,.94,1.12]],
  [[.02,-.9,-.64,.72,.9,-.5,-.75],[.93,1.1,.8,1.25,.85,1.18,1.04]]
];

function coastline(profile,length,random) {
  const direction=random()<.5?-1:1, amplitude=between(random,4.5,8.8)*direction;
  const width=between(random,5.6,7.1);
  const centers=profile[0].map(v=>amplitude*v+between(random,-.75,.75));
  const widths=profile[1].map(v=>width*v+between(random,-.34,.34));
  const stations=[0,...[1,2,3,4,5].map(i=>(i+between(random,-.18,.18))/6),1];
  const cross=z=>{
    const t=cap(.5-z/length,0,1);
    let i=0;
    while(i<5 && t>stations[i+1])i++;
    const u=smooth((t-stations[i])/(stations[i+1]-stations[i]));
    return [centers[i]+(centers[i+1]-centers[i])*u,widths[i]+(widths[i+1]-widths[i])*u];
  };
  return cross;
}

function makeCrossings(h,count,length,cross,index,random) {
  if(!count)return [];
  const stations=count===2?[between(random,.29,.34),between(random,.68,.72)]:[between(random,.42,.58)];
  const side=random()<.5?-1:1, reserved=[];
  for(const [i,t] of stations.entries()) {
    const nearZ=length*(.5-t), [center,w]=cross(nearZ);
    const x=center+side*(i?-1:1)*between(random,.16,.43)*w;
    const rise=index===1?between(random,.54,.75):between(random,.64,1.28);
    const gap=index===1?between(random,1.16,1.38):between(random,1.24,1.91);
    const ramp={x,z:0,angle:0,length:between(random,4.58,5.48),width:between(random,2.85,3.85),
      rise:rise+between(random,.33,.48)};
    ramp.z=nearZ+rampLip(ramp);
    const farZ=nearZ-gap, staging=[x,ramp.z+1.65], landing=[x,farZ-2];
    const c={nearZ,farZ,rise,rampIndex:h.ramps.length,staging,landing};
    h.crossings.push(c);h.ramps.push(ramp);
    reserved.push(footprintAt([x,staging[1]+.85],[x,farZ-6.4],ramp.width*.5+.32));
  }
  return reserved;
}

function expeditionBoundary(length,cross,lanes) {
  const half=length*.5, ring=[];
  function bank(z,side) {
    const [mid,w]=cross(z);
    let x=mid+side*w;
    // The run-up and the landing green must stay inside a curving shoreline.
    for(const lane of lanes) {
      const outside=Math.max(0,z-lane.a[1],lane.b[1]-z);
      const blend=smooth(cap(1-outside/2.9,0,1));
      const extra=side*(lane.a[0]+side*(lane.r+1.35)-x);
      if(extra>0)x+=side*extra*blend;
    }
    return x;
  }
  function end(z,start) {
    const left=bank(z,-1), right=bank(z,1), w=(right-left)*.5;
    for(let k=1;k<24;k++) {
      const a=start+k*Math.PI/24;
      ring.push([left+w+w*Math.cos(a),z+2.2*Math.sin(a)]);
    }
  }
  for(let i=0;i<=96;i++){const z=half-length*i/96;ring.push([bank(z,-1),z]);}
  end(-half,Math.PI);
  for(let i=96;i>=0;i--){const z=half-length*i/96;ring.push([bank(z,1),z]);}
  end(half,0);
  return ring;
}

function sweptRadius(m) {
  if(m.mode==='orbit')return m.half+m.amplitude+m.r;
  if(m.mode==='slide')return Math.hypot(m.half,m.amplitude)+m.r;
  return m.half+m.r;
}

function proposeEncounter(kind,h,t,side,index,random) {
  if(['tube','water','ramp'].includes(kind)) {
    const feature=proposeFeature(kind,h,t,side,1,index,random);
    if(kind==='tube') {
      const base=h.crossings.reduce((y,c)=>y+(feature.value.points[0][2]<=c.farZ?c.rise:0),0);
      for(const p of feature.value.points)p[1]+=base;
    }
    return feature;
  }
  const p=laneAt(h,t,side), [x,z]=p;
  const next=laneAt(h,t+.035,side), previous=laneAt(h,t-.035,side);
  const angle=cap(Math.atan2(next[0]-previous[0],previous[1]-next[1])+between(random,-.14,.14),-1.15,1.15);
  if(['swing','orbit','slide','spin'].includes(kind)) {
    const amplitude=kind==='spin'?0:kind==='swing'?between(random,.72,1.4):between(random,.78,1.42);
    const m={mode:kind,x,z,angle:angle+between(random,-.45,.45),amplitude,half:between(random,.84,1.53),
      r:between(random,.17,.25),height:between(random,.48,.74),rate:between(random,.58,1.23)*(random()<.5?-1:1),
      phase:between(random,0,2*Math.PI)};
    return {list:'movers',value:m,pieces:[footprintAt(p,p,sweptRadius(m))]};
  }
  if(['geyser','portal','belt'].includes(kind)) {
    const d={kind,x,z,angle,r:kind==='geyser'?between(random,.64,.92):between(random,.72,.92)};
    if(kind==='portal')d.pair=0;
    if(kind==='belt') {
      d.width=between(random,1.5,2.25);d.length=between(random,3.4,4.8);d.r=d.width*.5;
      const dx=Math.sin(angle)*d.length*.5, dz=-Math.cos(angle)*d.length*.5;
      return {list:'devices',value:d,pieces:[footprintAt([x-dx,z-dz],[x+dx,z+dz],d.r)]};
    }
    return {list:'devices',value:d,pieces:[footprintAt(p,p,d.r+.24)]};
  }
  let r,height,a=p,b=p;
  if(kind==='stone') {
    const reach=between(random,.70,1.55), yaw=angle+between(random,-.64,.64);
    const sx=Math.cos(yaw)*reach, sz=Math.sin(yaw)*reach;
    a=[x-sx,z-sz];b=[x+sx,z+sz];r=between(random,.27,.48);height=between(random,.45,.78);
  } else {
    const bounds={drum:[.52,.78,.57,.76],bollard:[.32,.52,.68,.93],totem:[.42,.63,.92,1.38]}[kind];
    r=between(random,bounds[0],bounds[1]);height=between(random,bounds[2],bounds[3]);
  }
  return {list:'obstacles',value:{kind,a,b,r,height},pieces:[footprintAt(a,b,r)]};
}

function placeEncounter(kind,h,index,random,occupied,edges,compact=false) {
  // Scramble testing order without biasing all encounters toward the tee.
  const stations=shuffled(Array.from({length:15},(_,i)=>(i+1)/16),random);
  const sides=shuffled([-.65,-.32,0,.32,.65],random);
  for(const t of stations)for(const side of sides) {
    const f=proposeEncounter(kind,h,t,side,index,random);
    if(compact && f.list==='movers') {
      const m=f.value;
      m.half*=.62;
      if(m.mode==='orbit'||m.mode==='slide')m.amplitude*=.56;
      f.pieces[0].r=sweptRadius(m);
    }
    if(!fits(h,f.pieces,occupied,edges))continue;
    if(kind==='portal') {
      const entrance=f.value;
      const band=h.crossings.filter(c=>entrance.z<=c.farZ).length;
      for(const u of stations)for(const opposite of sides) {
        if(u>t)continue;
        const g=proposeEncounter('portal',h,u,opposite,index,random);
        if(Math.hypot(g.value.x-entrance.x,g.value.z-entrance.z)<5.3)continue;
        if(h.crossings.filter(c=>g.value.z<=c.farZ).length!==band)continue;
        if(!fits(h,g.pieces,occupied,edges))continue;
        addFeature(h,g,occupied);addFeature(h,f,occupied);
        return true;
      }
      continue;
    }
    addFeature(h,f,occupied);
    return true;
  }
  return false;
}

export function generateExpeditionCourse(seed) {
  const random=seeded((seed^0x7e352ac9)>>>0);
  const opening=generateClassicCourse(seed,1)[0];
  const course=[{...opening,theme:'harbor',ramps:[],crossings:[],tubes:[],movers:[],devices:[]}];
  const names=Object.fromEntries(Object.entries(EXPEDITION_NAMES).map(([theme,values])=>[theme,shuffled(values,random)]));
  const themes=['harbor',...Array.from({length:6},()=>shuffled(['harbor','ruins','volcano'],random)).flat()];
  const tiers=[0,1,...shuffled([0,1,0,2,1,0,1],random),...shuffled([2,1,0,2,1,0,1,1,2],random)];
  const profiles=Array.from({length:3},()=>shuffled(COASTLINES,random)).flat();
  const modes=Array.from({length:5},()=>shuffled(['swing','orbit','slide','spin'],random)).flat();
  const kits=Array.from({length:6},()=>shuffled(['portal','belt','geyser'],random)).flat();
  const sideshows=Array.from({length:6},()=>shuffled(['tube','water','ramp'],random)).flat();
  const jobs=tiers.map((n,i)=>n && i%3===0?[sideshows[i-1]]:[]);
  for(const first of [1,9]) {
    // Schedule the three classic stunts on spacious decks in each nine.
    const open=tiers.map((count,i)=>!count&&i>=first&&i<(first===1?9:18)?i:0).filter(Boolean);
    const tickets=first===1?sideshows.slice(0,3):sideshows.slice(9,12);
    tickets.forEach((kind,k)=>jobs[open[k%open.length]].push(kind));
    if(!open.some(i=>kits[i-1]==='portal')) {
      const portal=kits.findIndex((kind,i)=>kind==='portal' && i>=first-1 && i<(first===1?8:17));
      [kits[portal],kits[open[0]-1]]=[kits[open[0]-1],kits[portal]];
    }
  }
  for(let index=1;index<HOLE_COUNT;index++) {
    const theme=themes[index], count=tiers[index];
    const length=Math.max(count===2?43:30,30+(index-1)*1.80+between(random,0,5.6));
    const cross=coastline(profiles[index-1],length,random), end=length*.5;
    const h={name:names[theme].pop(),theme,description:'',par:0,
      tee:[cross(end)[0]+between(random,-1.2,1.2),end],cup:[cross(-end)[0]+between(random,-1.7,1.7),-end],
      crossings:[],ramps:[],tubes:[],movers:[],devices:[],terrain:[],obstacles:[]};
    const occupied=makeCrossings(h,count,length,cross,index,random);
    h.boundary=expeditionBoundary(length,cross,occupied);
    const edges=fairwayEdges(h);
    for(const c of h.crossings) {
      const z=(c.nearZ+c.farZ)*.5;
      occupied.push(footprintAt([-40,z],[40,z],(c.nearZ-c.farZ)*.5+.45));
    }
    const mode=modes[index-1], kit=kits[index-1];
    placeEncounter(kit,h,index,random,occupied,edges);
    if(!placeEncounter(mode,h,index,random,occupied,edges))placeEncounter(mode,h,index,random,occupied,edges,true);
    for(const kind of jobs[index])placeEncounter(kind,h,index,random,occupied,edges);
    const second=modes[index%4+4];
    if(length>46)placeEncounter(second,h,index,random,occupied,edges);
    if(length>38)placeEncounter(kit==='geyser'?'belt':'geyser',h,index,random,occupied,edges);
    placeUndulations(h,index,random,occupied);
    const posts=shuffled(['drum','bollard','totem'],random);
    const objects=[...posts,'stone',posts[0],'stone',posts[1],posts[2],'stone'];
    for(const kind of objects.slice(0,Math.min(9,4+Math.floor(length/11))))placeEncounter(kind,h,index,random,occupied,edges);
    h.par=Math.min(7,Math.max(3,Math.round(length/14)+count+1));
    const deviceName={portal:'Twin portals',geyser:'Geyser vents',belt:'Power belts'}[kit];
    h.description=count===2?'Two terrace jumps':count===1?'Terrace jump':deviceName;
    course.push(h);
  }
  return course;
}

// A round draws dimensions and handedness for named hole designs. Each
// encounter owns its lane, its obstacles and the approach to the next shot.
const DESIGNS = [
  ['Pilot Cut','harbor',['gate'],'green','Play around the end of the breakwater.'],
  ['Lantern Lookout','harbor',[],'loft','Climb the timber ramp to the lighthouse green.'],
  ['Twin Moorings','harbor',['split'],'green','Choose a side of the long mooring island.'],
  ['Serpent Arcade','ruins',['slalom'],'green','Thread the two alternating stone gates.'],
  ['Signal Bridge','harbor',['swing'],'loft','Pass the swinging bridge arm, then climb to the flag.'],
  ['Moonwell Passage','ruins',['portal'],'green','Take the archway shortcut or play through the gate.'],
  ['Cinder Narrows','volcano',['channel'],'green','Carry the channel from the marked approach.'],
  ['Echo Gallery','ruins',['tube'],'twins','Choose the covered passage and one of two green ramps.'],
  ['Beacon Relay','harbor',['gate'],'relay','Land on the first pier, then line up the upper green.'],
  ['Copper Foundry','volcano',['slide','gate'],'vent','Use the ramp or the steam vent to reach the flag.'],
  ['Kings Causeway','ruins',['gate','channel'],'loft','Round the gate and cross the cut before the final ascent.'],
  ['Fireglass Flume','volcano',['belt','slalom'],'green','Take the powered lane before the switchbacks.'],
  ['Cloud Temple','ruins',['orbit'],'relay','Clear the orbiting guard and climb two temple courts.'],
  ['Tideglass Locks','harbor',['slalom','split'],'twins','Choose your line through the locks and up either ramp.'],
  ['Crater Crown','volcano',['tube','channel'],'vent','Cross the rift and reach the crater green.'],
  ['Rainmaker Steps','ruins',['portal','swing'],'relay','Find the temple shortcut and transfer between raised courts.'],
  ['Summit Signal','volcano',['split','channel'],'relay','Cross the lava cut and climb both summit terraces.']
];
const MODULE_LENGTH={gate:10,slalom:15,split:12,tube:15,swing:12,slide:12,orbit:13,belt:13,portal:14,channel:19};

function nodeAt(p,kind,extra={}) {return {x:p[0],z:p[1],kind,...extra};}
function roundedPad(x,front,back,width,corner) {
  const left=x-width/2,right=x+width/2,ring=[];
  // Positive signed area in world x/z, matching the turf outline.
  for(const [cx,cz,start] of [[left+corner,back+corner,Math.PI],[right-corner,back+corner,1.5*Math.PI],
    [right-corner,front-corner,0],[left+corner,front-corner,.5*Math.PI]]) {
    for(let j=0;j<=6;j++) {
      const a=start+j*Math.PI/12;
      ring.push([cx+corner*Math.cos(a),cz+corner*Math.sin(a)]);
    }
  }
  return ring;
}
function barrier(h,a,b,r=.32,kind='stone',role='gate') {
  const height={stone:.57,drum:.66,bollard:.84,totem:1.13}[kind];
  h.obstacles.push({a,b,r,kind,role,height});
}
function endPost(h,p) {
  const kind={harbor:'bollard',ruins:'totem',volcano:'drum'}[h.theme];
  barrier(h,p,p,kind==='drum'?.51:.43,kind,'bank post');
}
function outerBank(h,m,random) {
  // A shaped shoulder feeds a stray ball back toward the playable lane. On
  // gates it sits in the closed pocket; on forks it borders the outside rail.
  const x=m.x-m.side*m.w*.91, z=m.z-m.length*(m.kind==='channel'?.23:.48);
  h.terrain.push({x,z,rx:between(random,1.28,1.85),rz:between(random,2.3,3.25),
    cos:1,sin:0,rise:between(random,.46,.97)});
}
function forkLane(h,m,random) {
  const {x,z,length,w,side,kind}=m;
  const mid=z-length*.5, near=mid+length*.22, far=mid-length*.22;
  barrier(h,[x,near],[x,far],between(random,.62,.87),'stone','divider');
  endPost(h,[x,near+.21]);endPost(h,[x,far-.21]);
  const dx=side*w*.52, dry=[[x-dx,near+.65],[x-dx,far-.65]];
  const quick=[[x+dx,near+.65],[x+dx,far-.65]];
  if(kind==='belt')h.devices.push({kind:'belt',x:x+dx,z:mid,angle:0,width:1.45,length:near-far,r:.725});
  if(kind==='tube') {
    const radius=.64,points=[];
    for(let i=0;i<=32;i++) {
      const t=i/32;
      points.push([x+dx+side*.65*Math.sin(Math.PI*t)**2,m.level+radius,near+.38-(near-far+.76)*t]);
    }
    h.tubes.push({radius,points});
  }
  return [dry.map(p=>nodeAt(p,'gate')),quick.map(p=>nodeAt(p,'gate'))];
}
function wallGate(h,m,fraction,side) {
  const z=m.z-m.length*fraction,x=m.x;
  const clearance=Math.min(2.2,m.w*.46), lane=x+side*(m.w-clearance*.5);
  const tip=[x+side*(m.w-clearance),z-.16];
  barrier(h,[x-side*(m.w-.28),z+.16],tip);
  endPost(h,tip);
  return [nodeAt([lane,z+1.0],'gate'),nodeAt([lane,z-1.0],'gate')];
}
function timedGate(h,m,random) {
  const reach=1.1, gap=m.w*.52, z=m.z-m.length*.5;
  // A central divider creates a wide permanent passage opposite the guarded
  // lane. The swept arm is centred in the shorter lane's throat.
  barrier(h,[m.x,z+.98],[m.x,z-.98],.61,'stone','divider');
  endPost(h,[m.x,z+1.20]);endPost(h,[m.x,z-1.20]);
  const mover={mode:m.kind,x:m.x+m.side*gap,z,angle:0,half:reach,r:.19,height:.57,
    amplitude:m.kind==='swing'?1.12:m.kind==='orbit'?.72:1.04,rate:between(random,.72,1.06),phase:between(random,0,Math.PI*2)};
  h.movers.push(mover);
  const branch=(offset)=>[nodeAt([m.x+offset,z+2],'gate'),nodeAt([m.x+offset,z-2],'gate')];
  return [branch(-m.side*gap),branch(m.side*gap)];
}
function waterTransfer(h,m,random) {
  const r={x:m.x+m.side*m.w*.26,z:m.z-3.1,angle:0,length:between(random,4.55,4.95),width:3.35,rise:0};
  const rise=between(random,.65,.90), nearZ=r.z-rampLip(r), farZ=nearZ-between(random,1.24,1.65);
  r.rise=rise+.40;
  r.staging=[r.x,r.z+1.45];r.landing=[r.x,farZ-2.9];
  const rampIndex=h.ramps.length;
  h.ramps.push(r);
  h.crossings.push({nearZ,farZ,rise,rampIndex,staging:r.staging,landing:r.landing});
  return [[nodeAt(r.staging,'staging',{rampIndex}),nodeAt(r.landing,'landing',{rampIndex})]];
}
function buildModule(h,m,random) {
  if(m.kind==='channel')return waterTransfer(h,m,random);
  if(['split','tube','belt'].includes(m.kind))return forkLane(h,m,random);
  if(['slide','orbit','swing'].includes(m.kind))return timedGate(h,m,random);
  if(m.kind==='slalom')return [[...wallGate(h,m,.30,m.side),...wallGate(h,m,.70,-m.side)]];
  const dry=wallGate(h,m,.5,m.side);
  if(m.kind!=='portal')return [dry];
  const x=m.x-m.side*m.w*.50, a=[x,m.z-m.length*.21],b=[x,m.z-m.length*.80];
  for(const [px,pz] of [a,b])h.devices.push({kind:'portal',pair:0,x:px,z:pz,angle:0,r:.85});
  return [dry,[nodeAt(a,'portal'),nodeAt(b,'portal')]];
}

function padTransfer(h,x,footZ,source,level,depth,width,angle,random) {
  const rise=between(random,.76,1.07), top=level+rise;
  const r={x,z:footZ,angle,length:between(random,3.88,4.45),width:between(random,2.72,3.2),
    rise:rise+between(random,.19,.30),platformIndex:h.platforms.length};
  const sn=Math.sin(angle),cs=Math.cos(angle),lip=rampLip(r);
  if(source){r.base=source.p.top;r.sourcePlatform=source.r.platformIndex;r.z=source.back+r.length*cs+.24;}
  const gap=source?between(random,1.16,1.40):between(random,.62,.88);
  const front=r.z-(lip+gap)*cs;
  const landing=[r.x+(lip+2.6)*sn,front-2.2], cx=landing[0];
  r.staging=[r.x-1.35*sn,r.z+1.35*cs];r.landing=landing;
  const p={ring:roundedPad(cx,front,front-depth,width,.67),top,role:'landing',landing,angle};
  const rampIndex=h.ramps.length;
  h.ramps.push(r);h.platforms.push(p);
  return {p,r,rampIndex,cx,front,back:front-depth,width};
}
function finishDeck(h,section,random) {
  const {x,z,w,side,kind,level}=section;
  if(kind==='green') {
    h.cup=[x+side*between(random,.42,1.04),z-section.length+1.55];
    return [];
  }
  const twin=kind==='twins', relay=kind==='relay';
  const angle=side*between(random,.07,.15), footX=x+(twin?-side*2.10:side*.48);
  const first=padTransfer(h,footX,z-3,null,level,relay?12.45:10.4,twin?10.4:relay?10.1:8.1,angle,random);
  const nodes=t=>[nodeAt(t.r.staging,'staging',{rampIndex:t.rampIndex}),nodeAt(t.r.landing,'landing',{rampIndex:t.rampIndex})];
  const primary=nodes(first), paths=[primary];
  let pin=first;
  if(relay) {
    // The complete second ramp sits on the first court. Its lip looks over
    // the court's back edge, with flat turf behind the foot to set up again.
    const second=padTransfer(h,first.cx-side*2.04,0,first,first.p.top,9.9,8.2,-side*between(random,.045,.095),random);
    primary.push(...nodes(second));pin=second;
  } else if(twin) {
    const r={...first.r,x:first.cx+side*4.35,angle:-angle,width:2.48};
    const sn=Math.sin(r.angle),cs=Math.cos(r.angle);
    r.staging=[r.x-1.35*sn,r.z+1.35*cs];
    r.landing=[r.x+(r.z-first.front+2.15)*sn,first.front-2.15];
    const rampIndex=h.ramps.length;h.ramps.push(r);paths.push(nodes({r,rampIndex}));
  } else if(kind==='vent') {
    const d={kind:'geyser',x:first.cx-side*2.80,z:first.front+1.46,angle:0,r:.78};
    h.devices.push(d);
    paths.push([nodeAt([d.x,d.z+1.45],'staging'),nodeAt([d.x,d.z],'geyser'),nodeAt([d.x,first.front-2.1],'landing')]);
  }
  pin.p.role='cup';h.cupHeight=pin.p.top;
  h.cup=[pin.cx+side*between(random,.72,1.38),pin.back+2.15];
  return paths;
}

function modularHole(design,random) {
  const [name,theme,encounters,finish,description]=design;
  const handed=random()<.5?-1:1, start=between(random,-.8,.8);
  let z=0,x=start,w=3.2;
  const stations=[[z,x,w]],sections=[];
  for(const [i,kind] of [...encounters,finish].entries()) {
    // Longitudinal transitions join the authored rooms into a single bent coast.
    const side=(i%2?-handed:handed), isFinish=i===encounters.length;
    const nextX=x+side*between(random,i===0?.5:1.8,i===0?2:5.2);
    z-=i===0?2.8:between(random,4.4,5.8);
    x=nextX;
    w=isFinish?(kind==='green'?4.15:kind==='relay'?9.4:kind==='twins'?9.2:7.8):between(random,4.4,5.35);
    stations.push([z,x,w]);
    const length=isFinish?({green:6.4,loft:21.5,twins:21.5,vent:21.5,relay:34.2})[kind]
      :MODULE_LENGTH[kind]*between(random,.94,1.08);
    sections.push({kind,x,z,w,length,side});
    z-=length;stations.push([z,x,w]);
  }
  const length=-z,half=length/2;
  const cross=worldZ=>{
    const q=cap(worldZ-half,-length,0);
    let i=0;
    while(i<stations.length-2 && q<stations[i+1][0])i++;
    const [z0,x0,w0]=stations[i],[z1,x1,w1]=stations[i+1];
    const t=smooth((q-z0)/(z1-z0));
    return [x0+(x1-x0)*t,w0+(w1-w0)*t];
  };
  const h={name,theme,description,par:0,tee:[start,half-.24],cup:[],boundary:expeditionBoundary(length,cross,[]),
    obstacles:[],ramps:[],tubes:[],movers:[],devices:[],terrain:[],crossings:[],platforms:[],route:[],routes:[]};
  const legs=[];
  for(const [i,section] of sections.entries()) {
    section.z+=half;
    section.level=h.crossings.reduce((total,c)=>total+c.rise,0);
    if(i<encounters.length || !encounters.length)outerBank(h,section,random);
    const branches=i===encounters.length?finishDeck(h,section,random):buildModule(h,section,random);
    if(branches.length)legs.push(branches);
    if(i<encounters.length)legs.push([[nodeAt([section.x,section.z-section.length+.2],'turn')]]);
  }
  function line(change=-1,branch=0) {
    return [nodeAt(h.tee,'tee'),...legs.flatMap((choices,i)=>choices[i===change?branch:0]),nodeAt(h.cup,'cup')];
  }
  h.route=line();h.routes=[h.route];
  legs.forEach((choices,i)=>{for(let j=1;j<choices.length;j++)h.routes.push(line(i,j));});
  h.par=Math.min(8,Math.max(3,Math.round(length/17)+1+h.platforms.length+h.crossings.length));
  return h;
}

export function generateCourse(seed) {
  const random=seeded((seed^0xac3e682d)>>>0),opening=generateClassicCourse(seed,1)[0];
  const route=[nodeAt(opening.tee,'tee'),nodeAt(opening.cup,'cup')];
  const first={...opening,theme:'harbor',platforms:[],ramps:[],crossings:[],tubes:[],movers:[],devices:[],route,routes:[route]};
  const order=[...DESIGNS.slice(0,2),...shuffled(DESIGNS.slice(2,7),random),
    ...shuffled(DESIGNS.slice(7,11),random),...shuffled(DESIGNS.slice(11,16),random),DESIGNS.at(-1)];
  return [first,...order.map(design=>modularHole(design,random))];
}
