import * as T from '../vendor/three.module.js';

const TAU = Math.PI * 2;
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const up = V(0, 1);
const lerp = T.MathUtils.lerp;
const saffron = '#f6bb54', ivory = '#fbefd3', coral = '#e85c47', navy = '#284d58';
const brass = '#d9a85e', wood = '#b77f54', aqua = '#379e97';
const jade = '#547d66', clay = '#ab7050', stone = '#d5a47e', brightStone = '#ecd0a3';

// Bake a local prop into one solid draw and, when needed, one illuminated draw.
// Prop-local materials and geometries can all be disposed on a hole change.
class Model {
  constructor() { this.batches = new Map(); }
  geometry(geometry, color, glow = false) {
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    const { position, normal, color: vertexColor } = geometry.attributes;
    let batch = this.batches.get(glow);
    if (!batch) {
      batch = { positions: [], normals: [], colors: [], indices: [] };
      this.batches.set(glow, batch);
    }
    const base = batch.positions.length / 3, tint = new T.Color(color);
    for (let i = 0; i < position.count; i++) {
      batch.positions.push(position.getX(i), position.getY(i), position.getZ(i));
      batch.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      batch.colors.push(tint.r * (vertexColor?.getX(i) ?? 1),
        tint.g * (vertexColor?.getY(i) ?? 1), tint.b * (vertexColor?.getZ(i) ?? 1));
    }
    if (geometry.index) {
      for (const i of geometry.index.array) batch.indices.push(base + i);
    } else {
      for (let i = 0; i < position.count; i++) batch.indices.push(base + i);
    }
    geometry.dispose();
  }
  build(name) {
    const group = new T.Group();
    group.name = name;
    for (const [glow, b] of this.batches) {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(b.positions, 3));
      geo.setAttribute('normal', new T.Float32BufferAttribute(b.normals, 3));
      geo.setAttribute('color', new T.Float32BufferAttribute(b.colors, 3));
      geo.setIndex(b.indices);
      const mat = glow
        ? new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
        : new T.MeshStandardMaterial({ vertexColors: true, roughness: .70, metalness: .06, side: T.DoubleSide });
      const mesh = new T.Mesh(geo, mat);
      mesh.castShadow = !glow;
      mesh.receiveShadow = !glow;
      group.add(mesh);
    }
    return group;
  }
}

function cylinder(m, x, z, bottom, top, r0, r1, color, n = 32, glow = false) {
  const g = new T.CylinderGeometry(r1, r0, top - bottom, n);
  m.geometry(g.translate(x, (top + bottom) / 2, z), color, glow);
}
function ball(m, x, y, z, rx, ry, rz, color, glow = false) {
  const g = new T.SphereGeometry(1, 24, 14);
  m.geometry(g.scale(rx, ry, rz).translate(x, y, z), color, glow);
}
function beam(m, a, b, radius, color, sides = 10) {
  const axis = b.clone().sub(a), mid = a.clone().lerp(b, .5);
  const q = new T.Quaternion().setFromUnitVectors(up, axis.clone().normalize());
  const g = new T.CylinderGeometry(radius, radius, axis.length(), sides);
  m.geometry(g.applyQuaternion(q).translate(mid.x, mid.y, mid.z), color);
}
function hoop(m, x, y, z, radius, thickness, color, plane = 'floor', glow = false) {
  const g = new T.TorusGeometry(radius, thickness, 7, 42);
  if (plane === 'floor') g.rotateX(-Math.PI / 2);
  if (plane === 'side') g.rotateY(Math.PI / 2);
  m.geometry(g.translate(x, y, z), color, glow);
}
function block(m, x, y, z, width, height, depth, color, rounding = .044, yaw = 0) {
  // Round the corners in plan, then ease the upper and lower edges.
  const r = Math.min(rounding, width * .20, depth * .20, height * .26);
  const w = width / 2 - r / 2, d = depth / 2 - r / 2, shape = new T.Shape();
  shape.moveTo(-w + r, -d);
  shape.lineTo(w-r, -d); shape.quadraticCurveTo(w, -d, w, -d+r);
  shape.lineTo(w, d-r); shape.quadraticCurveTo(w, d, w-r, d);
  shape.lineTo(-w+r, d); shape.quadraticCurveTo(-w, d, -w, d-r);
  shape.lineTo(-w, -d+r); shape.quadraticCurveTo(-w, -d, -w+r, -d);
  const g = new T.ExtrudeGeometry(shape, { depth: height-r, bevelEnabled: true,
    bevelThickness: r/2, bevelSize: r/2, bevelSegments: 2, curveSegments: 3 });
  m.geometry(g.rotateX(-Math.PI/2).translate(0, -(height-r)/2, 0)
    .rotateY(yaw).translate(x, y, z), color);
}
function ribbon(m, points, color, radius = .04) {
  const curve = new T.CatmullRomCurve3(points);
  m.geometry(new T.TubeGeometry(curve, points.length * 3, radius, 7, false), color);
}
function surface(m, rings, sides, sample, tint, glow = false) {
  const pos = [], colors = [], ix = [];
  for (let j = 0; j <= rings; j++) {
    for (let i = 0; i <= sides; i++) {
      const t = j / rings, a = i / sides;
      const p = sample(t, a), c = new T.Color(tint(t, a));
      pos.push(p.x, p.y, p.z); colors.push(c.r, c.g, c.b);
      if (j < rings && i < sides) {
        const n = j * (sides + 1) + i;
        ix.push(n, n + sides + 1, n + 1, n + 1, n + sides + 1, n + sides + 2);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(ix); geo.computeVertexNormals();
  m.geometry(geo, '#ffffff', glow);
}
function crag(m, x, z, rx, rz, top, colors, phase = .42) {
  // A separate shoal anchors each outpost even when the course's coastline recedes.
  const rows = [[1.14, -1.95], [1.07, -1.48], [.96, -.98], [.84, top-.11], [.73, top], [.001, top+.015]];
  surface(m, rows.length-1, 40, (t, u) => {
    const [r, y] = rows[Math.round(t * (rows.length - 1))], a = u * TAU;
    const noise = 1 + .066*Math.cos(3*a+phase) + .038*Math.sin(6*a-phase);
    return V(x+rx*r*noise*Math.cos(a), y + .035*Math.sin(5*a)*r, z+rz*r*noise*Math.sin(a));
  }, (t, u) => new T.Color(colors[Math.min(colors.length-1, Math.floor(t * colors.length))])
    .multiplyScalar(.96+.04*Math.cos(u*TAU*7+phase)));
}
function dock(m, x, z, length = 3) {
  block(m, x, -.16, z, 1.03, .20, length, '#82583c');
  const count = Math.ceil(length/.23), step = length/count;
  for (let i=0; i<count; i++) {
    block(m, x, -.01, z-length/2+step*(i+.5), 1.13, .105, step-.017,
      i%3 ? '#d8a36d' : '#c79463', .022);
  }
  for (const sx of [-.5,.5]) for (const f of [-.45,.15,.45]) {
    const px=x+sx, pz=z+length*f;
    cylinder(m, px, pz, -1.75, .17, .090, .080, wood, 14);
    cylinder(m, px, pz, .10, .19, .083, .079, ivory, 14);
  }
}
function buoy(color) {
  const m = new Model();
  ball(m, 0, -1.10, 0, .43, .48, .43, color);
  cylinder(m, 0, 0, -1.19, -1.02, .431, .429, ivory);
  cylinder(m, 0, 0, -.85, -.38, .23, .12, color);
  for (const s of [-1,1]) beam(m, V(s*.1,-.44), V(s*.055,-.03), .024, navy);
  hoop(m, 0,-.055,0,.079,.021,brass);
  ball(m, 0,.025,0,.060,.095,.060,saffron,true);
  return m.build('Channel buoy');
}
function lighthouse() {
  const m = new Model();
  crag(m, 0, 0, 2.06, 1.68, -.19, ['#726d69','#b89378','#d6bc8b','#ead49e']);
  cylinder(m, 0,0,-.27,.04,.99,.94,'#b4a084',48);
  cylinder(m, 0,0,.035,.22,.94,.83,ivory,48);
  const bands = [ivory,coral,ivory,coral,ivory];
  for (let i=0; i<bands.length; i++) {
    cylinder(m, 0,0,.19+i*.68,.19+(i+1)*.68,
      .78-i*.070,.78-(i+1)*.070,bands[i],48);
  }
  block(m, 0,.53,.75,.34,.67,.069,navy);
  block(m, -.03,.55,.793,.19,.44,.035,'#44716d');
  for (const [y,r,angle] of [[1.28,.680,.23],[2.05,.585,1.62],[2.80,.510,.55]]) {
    const x=r*Math.sin(angle),z=r*Math.cos(angle);
    const disk = new T.CylinderGeometry(.126,.126,.075,24);
    m.geometry(disk.rotateX(Math.PI/2).rotateY(angle).translate(x,y,z),brass);
    const pane = new T.CylinderGeometry(.092,.092,.08,24);
    m.geometry(pane.rotateX(Math.PI/2).rotateY(angle).translate(x+.013*Math.sin(angle),y,z+.013*Math.cos(angle)),navy);
  }
  cylinder(m,0,0,3.55,3.69,.46,.78,navy);
  cylinder(m,0,0,3.69,3.77,.78,.78,ivory);
  for (let i=0;i<12;i++) {
    const a=TAU*i/12, px=Math.cos(a)*.716,pz=Math.sin(a)*.716;
    cylinder(m,px,pz,3.76,4.09,.022,.019,navy,8);
  }
  hoop(m,0,4.07,0,.716,.025,navy);
  hoop(m,0,3.90,0,.716,.014,navy);
  cylinder(m,0,0,3.76,3.94,.43,.42,navy);
  cylinder(m,0,0,3.94,4.36,.353,.35,'#fed786',24,true);
  for (let i=0;i<8;i++) {
    const a=i*TAU/8,px=.38*Math.cos(a),pz=.38*Math.sin(a);
    cylinder(m,px,pz,3.89,4.44,.023,.023,navy,8);
  }
  for (const y of [4.04,4.15,4.26]) hoop(m,0,y,0,.354,.012,ivory);
  cylinder(m,0,0,4.40,4.48,.53,.53,navy);
  cylinder(m,0,0,4.48,4.85,.54,.085,coral,40);
  cylinder(m,0,0,4.80,5.02,.06,.033,brass);
  ball(m,0,5.01,0,.067,.08,.067,saffron);
  dock(m,1.62,.53,2.95);
  return m.build('Lantern Point lighthouse');
}
function crane() {
  const m = new Model();
  dock(m,0,0,3.30);
  block(m,0,.15,-.60,.78,.27,.85,aqua);
  cylinder(m,0,-.60,.26,.49,.33,.29,navy);
  cylinder(m,0,-.60,.44,1.91,.14,.11,saffron);
  cylinder(m,0,-.60,1.75,1.96,.16,.16,navy);
  for(const x of [-.095,.095]) {
    beam(m,V(x,1.85,-.68),V(x,2.53,.84),.051,saffron);
    beam(m,V(x,1.16,-.56),V(x,2.53,.84),.039,'#c17e40');
  }
  beam(m,V(0,2.5,.81),V(0,1.36,.81),.016,navy);
  hoop(m,0,1.28,.81,.085,.024,brass,'front');
  for (const [x,z,w] of [[-.20,.9,.30],[.13,1.0,.38],[-.2,1.23,.26]]) {
    block(m,x,.065+w*.5,z,w,w,w,'#bd8b5a',.027);
    block(m,x,.07+w*.58,z+w*.5,w*.12,w*.79,.014,'#dfb781',.008);
  }
  return m.build('Harbor cargo crane');
}

function sunDisc(m, x, y, z, size) {
  const disk = new T.CylinderGeometry(size,size,.085,40);
  m.geometry(disk.rotateX(Math.PI/2).translate(x,y,z),saffron);
  hoop(m,x,y,z+.046,size*.70,size*.048,clay,'front');
  for(let i=0;i<12;i++) {
    const a=i*TAU/12;
    beam(m,V(x+Math.cos(a)*size*.9,y+Math.sin(a)*size*.9,z+.025),
      V(x+Math.cos(a)*size*1.34,y+Math.sin(a)*size*1.34,z+.025),
      size*.066,brass,8);
  }
}
function vine(m, x, y, z, height, phase) {
  const points = [];
  for (let i=0;i<7;i++) {
    const t = i/6;
    points.push(V(x+Math.sin(phase+t*5)*.12,y-t*height,z+.030*Math.sin(t*8)));
  }
  ribbon(m,points,'#4b7b4c',.024);
  for (let i=0;i<6;i++) {
    const p=points[i],s=i%2?1:-1;
    const leaf=new T.SphereGeometry(1,14,8);
    m.geometry(leaf.scale(.062,.127,.031).rotateZ(s*.64)
      .translate(p.x+s*.054,p.y-.065,p.z+.030), i%3?'#639b55':'#87b75e');
  }
}
function bromeliad(m,x,y,z,size,phase) {
  for (let i=0;i<12;i++) {
    const a=phase+i*2.4, c=Math.cos(a),s=Math.sin(a);
    const tall=i>6, height=size*(tall?.76:.42), spread=size*(tall?.43:.88);
    surface(m,6,3,(t,u)=>{
      const out=spread*t;
      const w=size*.16*(2*u-1)*Math.sin(Math.PI*(.017+.970*t));
      const ridge=size*.055*Math.sin(Math.PI*t)*(1-Math.abs(2*u-1));
      return V(x+c*out-s*w,y+height*(Math.sin(t*Math.PI*.68)+t*.10)+ridge,z+s*out+c*w);
    },(t,u)=>new T.Color(tall?'#548b58':'#386e54').lerp(new T.Color('#a2be64'),t*.55+.13*Math.sin(u*Math.PI)));
  }
}
function masonry(m, x, z, base, height) {
  // Accents continue around all sides so a rotated inspection camera sees real relief.
  const w=.69;
  block(m,x,base+.12,z,.93,.24,.86,clay,.07);
  block(m,x,base+.275,z,.83,.11,.77,brightStone);
  const band=(height-.66)/4;
  for(let i=0;i<4;i++) block(m,x,base+.33+band*(i+.5),z,w,band-.012,.62,
    i%2 ? '#c39572' : stone,.034);
  const crown=base+height-.33;
  block(m,x,crown+.06,z,.78,.13,.69,jade);
  block(m,x,crown+.19,z,.93,.18,.81,brightStone);
  block(m,x,crown+.29,z,.87,.08,.77,clay);
  for(let i=0;i<3;i++) {
    const yp=base+.48+i*.30;
    block(m,x,yp,z+.317,.28,.047,.025,jade,.010);
    block(m,x+(i%2?.105:-.105),yp+.067,z+.318,.055,.16,.025,jade,.009);
  }
}
function temple() {
  const m = new Model();
  crag(m,0,0,3.04,2.40,-.21,['#796f65','#b78b69','#cba17c','#829263']);
  block(m,0,.035,0,4.11,.56,2.43,'#ba8966',.13);
  block(m,0,.335,-.07,3.63,.16,2.03,brightStone,.06);
  block(m,0,.47,-.11,3.32,.19,1.76,clay,.05);
  block(m,0,.61,-.11,3.42,.13,1.81,'#9d985f');
  for(let i=0; i<5; i++) {
    const top=.03+i*.13, z=1.72-i*.22;
    block(m,0,(top-.30)/2,z,1.25,top+.30,.34, i%2?stone:brightStone,.033);
  }
  for(const x of [-1,1]) masonry(m,x,-.24,.675,1.87);
  block(m,0,2.64,-.24,3.14,.25,.95,clay,.08);
  block(m,0,2.79,-.24,3.32,.12,1.02,brightStone,.06);
  block(m,0,2.975,-.24,2.77,.30,.83,stone,.06);
  for(const x of [-1.02,-.76,.76,1.02]) block(m,x,2.97,.182,.10,.17,.041,jade,.013);
  block(m,0,3.18,-.24,2.40,.14,.77,'#9a9862');
  block(m,0,3.33,-.24,1.40,.21,.56,brightStone,.04);
  sunDisc(m,0,3.17,.198,.40);
  vine(m,1.14,2.80,.27,1.24,.4);vine(m,1.34,2.8,.22,.73,.9);
  vine(m,-.97,2.10,.10,.96,2.2);
  bromeliad(m,-1.84,-.10,.86,.55,1.1);
  bromeliad(m,1.29,.67,-.67,.35,1.8);
  bromeliad(m,-.62,2.87,-.63,.30,.37);
  return m.build('Terraced sun gate');
}
function ruinOutpost() {
  const m = new Model();
  crag(m,0,0,1.42,1.48,-.32,['#817163','#b68b6c','#b5a17b','#83915c']);
  block(m,0,-.16,0,1.58,.36,1.63,stone,.09);
  masonry(m,-.24,-.12,.02,1.43);
  block(m,.56,.13,.33,.52,.25,.60,brightStone,.06,.38);
  block(m,.66,.335,.30,.37,.16,.38,'#9b9b6b',.035,.28);
  vine(m,-.35,1.39,.22,.79,1);
  bromeliad(m,.59,-.025,-.52,.49,2.1);
  return m.build('Garden watch pillar');
}
function stele() {
  const m = new Model();
  crag(m,0,0,.96,.88,-.28,['#8f7e6a','#b5a081','#98965d']);
  block(m,0,-.15,0,1.03,.33,.85,clay,.07);
  block(m,0,.09,0,.83,.22,.67,brightStone,.05);
  block(m,0,.64,0,.58,.92,.43,jade,.07);
  sunDisc(m,0,.68,.226,.16);
  block(m,0,1.13,0,.68,.12,.53,brightStone);
  return m.build('Sun marker');
}

const volcanoPalette = [
  '#615461','#544854','#66505b','#74565e','#875e61','#654c55','#4a3b48'
];
function volcanicFlank(t, a) {
  const dist=1-t, fluting=Math.sin(7*a+1.5*t)+.53*Math.sin(13*a-2*t)+.20*Math.sin(21*a+t);
  const r=(.94+2.71*dist**1.31) * (1+.049*Math.sin(3*a+.5)+.034*fluting);
  return V(r*Math.cos(a)+.18*t, -.52+3.65*t**1.27+
    (.08+.11*t**2)*Math.sin(5*a+.4)*(.32+.68*t)+.055*fluting, .83*r*Math.sin(a));
}
function lavaFlow(m, angle, bottom, width, phase) {
  for (const [w, color, offset] of [[1,'#dd4834',.028],[.58,'#ff943e',.042],[.20,'#ffcd65',.052]]) {
    surface(m,25,3,(t,s)=>{
      const h=bottom+(1-bottom)*t;
      const bend=(1-h)*(.23*Math.sin(8*h+phase)+.072*Math.sin(22*h-phase));
      const a=angle+bend+(s-.5)*width*w*(.40+.60*Math.sin(Math.PI*(.08+.88*t))**.50);
      const p=volcanicFlank(h,a);
      p.x+=Math.cos(a)*offset;p.z+=Math.sin(a)*offset;p.y+=offset*.5;
      return p;
    },()=>color,true);
  }
}
function volcano() {
  const m=new Model();
  crag(m,0,0,4.05,3.26,-.51,['#433b45','#675d60','#786c68','#675b5e']);
  surface(m,19,84,(t,u)=>volcanicFlank(t,u*TAU),(t,u)=>{
    const a=u*TAU, band=Math.min(6,Math.floor(t*7));
    const red=Math.max(0,Math.cos(6*a+2.7*t))*t*.14;
    return new T.Color(volcanoPalette[band])
      .lerp(new T.Color('#f98855'),red).multiplyScalar(.94+.075*Math.sin(7*a+t*1.5));
  });
  // Open caldera: distinct stone lip, firebrick inner wall and liquid pool.
  surface(m,5,84,(t,u)=>{
    const a=u*TAU,p=volcanicFlank(1,a), radial=1-.35*t;
    return V(.18+(p.x-.18)*radial,p.y-.12*t-.32*t*t,p.z*radial);
  },t=>new T.Color('#49353d').lerp(new T.Color('#ed6242'),t*.86));
  cylinder(m,.18,0,2.54,2.78,.74,.74,'#ff9937',64,true);
  ball(m,.21,2.78,.02,.48,.025,.38,'#ffd674',true);
  for(const [a,b,w,p] of [[1.68,.12,.15,.1],[.66,.48,.095,1.5],[2.60,.36,.11,1.0],[-1.25,.17,.12,2.4],[-2.38,.56,.086,.6]]) {
    lavaFlow(m,a,b,w,p);
  }
  return m.build('Ember caldera');
}
function basalt(m, x,z, bottom,height,radius,yaw,shade) {
  const rings=[[1,0],[1,.11],[.96,.78],[.85,.94],[.72,.98],[.013,1]];
  surface(m,rings.length-1,6,(t,u)=>{
    const [r,h]=rings[Math.round(t*(rings.length-1))],a=u*TAU+yaw;
    return V(x+r*radius*Math.cos(a),bottom+h*height+(.08*Math.cos(a+.5)*r*height)*t,z+r*radius*Math.sin(a));
  },t=>new T.Color(shade).lerp(new T.Color('#a39683'),t>.76?.29:0));
}
function vents(phase) {
  const m=new Model();
  crag(m,0,0,1.61,1.37,-.34,['#514950','#736367','#867470','#65585d']);
  for(const [x,z,h,r] of [[-.45,-.18,1.39,.34],[0,-.43,1.76,.38],[.46,-.21,1.19,.30],
    [.69,.08,.84,.26],[-.69,.14,.86,.24],[-.39,.38,.57,.22],[.15,.41,.71,.21]]) {
    basalt(m,x,z,-.38,h,r,phase+.3*x,x<0?'#665866':'#554d5b');
  }
  for (const [x,z] of [[.07,-.02],[-.26,.42]]) {
    ball(m,x,-.275,z,.24,.046,.17,'#ed663c',true);
    ball(m,x,-.258,z,.14,.053,.102,'#ffb453',true);
  }
  return m.build('Basalt vents');
}

function boundaryEdge(h, along, fraction, extent, direction) {
  const perpendicular=1-along, lo=fraction+extent[0], hi=fraction+extent[1];
  let edge=-Infinity;
  for (let i=0;i<h.boundary.length;i++) {
    const a=h.boundary[i],b=h.boundary[(i+1)%h.boundary.length];
    if (a[perpendicular]>=lo && a[perpendicular]<=hi) edge=Math.max(edge,direction*a[along]);
    for(const cut of [lo,hi]) {
      if((a[perpendicular]<cut)!==(b[perpendicular]<cut)) {
        const t=(cut-a[perpendicular])/(b[perpendicular]-a[perpendicular]);
        edge=Math.max(edge,direction*lerp(a[along],b[along],t));
      }
    }
  }
  return edge;
}

export function buildLandmarks(h,isle) {
  const group=new T.Group();
  group.name='Coastal landmarks';
  const {cx,cz,rx,rz}=isle;
  // Tall silhouettes sit beyond the cup end; satellites flank long holes.
  // Check the full rotated footprint against all boundary segments before placing.
  function stage(prop, along, sign, fraction, scale, yaw, coast=.88) {
    prop.scale.setScalar(scale);prop.rotation.y=yaw;
    const box=new T.Box3().setFromObject(prop),side=along===0?'x':'z',other=along===0?'z':'x';
    const u=(along===0?cz:cx)+fraction*(along===0?rz:rx);
    const center=along===0?cx:cz,radius=along===0?rx:rz;
    const shore=sign*center+radius*coast*Math.sqrt(Math.max(.10,1-fraction*fraction));
    const edge=boundaryEdge(h,along,u,[box.min[other]-.68,box.max[other]+.68],sign);
    const nearest=sign>0?box.min[side]:-box.max[side];
    prop.position[side]=sign*Math.max(shore,edge+.68-nearest);
    prop.position[other]=u;
    group.add(prop);
  }
  const scale=T.MathUtils.clamp(Math.max(rx*.77,rz)/10.5,.94,1.67);
  switch(h.theme) {
    case 'harbor':
      stage(lighthouse(),1,-1,.31,1.09*scale,-.32);
      stage(crane(),0,1,.31,.99*scale,-.37);
      stage(buoy(coral),0,-1,-.25,1.13,.15,1.24);
      stage(buoy(aqua),0,1,.78,1,.18,1.28);
      break;
    case 'ruins':
      stage(temple(),1,-1,.16,1.13*scale,.32);
      stage(ruinOutpost(),0,1,.45,scale,-.78);
      stage(stele(),0,-1,-.35,1.03*scale,.79);
      break;
    case 'volcano':
      stage(volcano(),1,-1,.15,1.12*scale,.19);
      stage(vents(.2),0,1,.43,1.04*scale,-.30);
      stage(vents(1.3),0,-1,-.42,.78*scale,1.39);
      break;
  }
  return group;
}
