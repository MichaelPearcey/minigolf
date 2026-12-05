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
export function surfaceAt(h,x,z) {
  let height=0, dx=0, dz=0;
  for(const p of h.terrain ?? []) {
    const ox=x-p.x, oz=z-p.z;
    const u=(ox*p.cos+oz*p.sin)/p.rx, v=(-ox*p.sin+oz*p.cos)/p.rz;
    const q=1-u*u-v*v;
    if(q<=0) continue;
    height+=p.rise*q*q*q;
    const slope=-6*p.rise*q*q;
    dx+=slope*(u*p.cos/p.rx-v*p.sin/p.rz);
    dz+=slope*(u*p.sin/p.rx+v*p.cos/p.rz);
  }
  return {height,dx,dz};
}

export function generateCourse(seed) {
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
