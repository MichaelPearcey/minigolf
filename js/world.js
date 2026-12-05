import * as T from '../vendor/three.module.js';
import {palm, planting, rocks, beachSet, cloud} from './scenery.js';
import {holes, RADIUS, CUP_RADIUS} from './course.js';

const TAU=Math.PI*2, V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const mat=(color,opts={})=>new T.MeshStandardMaterial({color,roughness:.8,...opts});
const mesh=(geo,material)=>new T.Mesh(geo,material);
function put(parent,obj,x,y,z) { obj.position.set(x,y,z); parent.add(obj); return obj; }
function rng(seed) { return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296); }
function tex(canvas) {const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t;}
function painted(w,h,draw) {
  const c=document.createElement('canvas'); c.width=w;c.height=h;
  draw(c.getContext('2d'),w,h); return tex(c);
}
function ballTexture() {
  return painted(512,256,(c,w,h)=>{
    c.fillStyle='#fff'; c.fillRect(0,0,w,h);
    for(let j=0;j<19;j++) for(let i=-1;i<36;i++){
      const x=(i+(j%2)*.5)*w/35,y=j*h/18;
      const g=c.createRadialGradient(x-1,y-1,.5,x,y,5.6);
      g.addColorStop(0,'#c7cdd0');g.addColorStop(.65,'#e5e8e5');g.addColorStop(.86,'#fff');g.addColorStop(1,'#f1f6f2');
      c.fillStyle=g;c.beginPath();c.ellipse(x,y,5.7,5,0,0,TAU);c.fill();
    }
  });
}
function turf() {
  const t=painted(512,512,(c,w,h)=>{
    const r=rng(71), d=c.createImageData(w,h);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      const i=(y*w+x)*4, stripe=y<h/2 ? 1:.915;
      const speck=(r()-.5)*19+Math.sin(x*.8+y*.5)*1.5;
      d.data[i]=99*stripe+speck;d.data[i+1]=186*stripe+speck;d.data[i+2]=69*stripe+speck*.8;d.data[i+3]=255;
    }c.putImageData(d,0,0);
  });
  t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(.33,.33);return t;
}
function sandTexture(){
  const t=painted(256,256,(c,w,h)=>{
    c.fillStyle='#ffdfa0';c.fillRect(0,0,w,h);const r=rng(21);
    for(let i=0;i<18000;i++){c.fillStyle=i%2?'rgba(180,116,69,.14)':'rgba(255,255,239,.52)';c.fillRect(r()*w,r()*h,r()*1.8+.4,r()*1.4+.3);}
  });t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(.64,.64);return t;
}
const sandMat=mat('white',{map:sandTexture()}), grass=mat('white',{map:turf()}),
  cream=mat('#ffedc8'), railPink=mat('#ed8d6f'), wood=mat('#9f643d'),
  deep=mat('#214a39'), white=mat('#fff8dc'), coral=mat('#ff654f');
function polar(a) {return 1+.068*Math.sin(3*a+.8)+.048*Math.cos(5*a-.5)+.023*Math.sin(7*a+.3);}
function island(parent,rx,rz,seed=0) {
  const levels=[[.02,-.41],[.72,-.43],[.86,-.49],[.94,-.62],[.995,-.96],[1.03,-1.26],[1.095,-1.56],[1.12,-1.72]];
  const points=[],uv=[],faces=[],N=144;
  for(const [r,y] of levels) for(let i=0;i<N;i++){
    const a=i/N*TAU, f=polar(a+seed)*r, x=rx*Math.cos(a)*f,z=rz*Math.sin(a)*f;
    points.push(x,y+.018*Math.sin(a*11+seed)*r,z);uv.push(x,z);
  }
  for(let k=0;k<levels.length-1;k++) for(let i=0;i<N;i++){
    const a=k*N+i,b=k*N+(i+1)%N,c=a+N,d=b+N;faces.push(a,b,c,b,d,c);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(faces);g.computeVertexNormals();
  const m=mesh(g,sandMat);m.receiveShadow=true;parent.add(m);
}
function outward(points,i) {
  const a=points[(i+points.length-1)%points.length], b=points[(i+1)%points.length];
  const x=b[1]-a[1],z=a[0]-b[0],len=Math.hypot(x,z);return [x/len,z/len];
}
function ribbon(parent,points,profile,materials) {
  const pos=[],ind=[],g=new T.BufferGeometry(),n=points.length;
  profile.forEach(([r,y])=>points.forEach(([x,z],i)=>{
    const [nx,nz]=outward(points,i);pos.push(x+nx*r,y,z+nz*r);
  }));
  for(let k=0;k<profile.length-1;k++) {
    for(let i=0;i<n;i++) {
      const a=k*n+i,b=k*n+(i+1)%n,c=a+n,d=b+n;ind.push(a,b,c,b,d,c);
    }
    g.addGroup(k*n*6,n*6,profile[k][2]||0);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(ind);g.computeVertexNormals();
  const m=mesh(g,materials);m.receiveShadow=m.castShadow=true;parent.add(m);
}
function course(parent,h){
  const shape=new T.Shape(h.boundary.map(([x,z])=>new T.Vector2(x,-z)));
  const hole=new T.Path();hole.absarc(h.cup[0],-h.cup[1],CUP_RADIUS,0,TAU,true);shape.holes.push(hole);
  const ground=mesh(new T.ShapeGeometry(shape,64),grass);ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;parent.add(ground);
  ribbon(parent,h.boundary,[[0,-.01,0],[0,.14,1],[.025,.19,1],[.065,.213,1],[.22,.213,1],[.255,.177,0],[.255,-.08,2],[.27,-.12,2],[.27,-.26,0],[.24,-.45,0]], [railPink,cream,white]);
  const lining=mesh(new T.CylinderGeometry(CUP_RADIUS,CUP_RADIUS*.86,.29,64,1,true),mat('#243e32',{side:T.DoubleSide}));
  put(parent,lining,h.cup[0],-.14,h.cup[1]); const bottom=mesh(new T.CircleGeometry(CUP_RADIUS,64),deep);
  bottom.rotation.x=-Math.PI/2;put(parent,bottom,h.cup[0],-.28,h.cup[1]);
  const rim=mesh(new T.TorusGeometry(CUP_RADIUS+.005,.018,10,64),cream);rim.rotation.x=-Math.PI/2;put(parent,rim,h.cup[0],.006,h.cup[1]);
  const teeMat=mat('#ecf1a5',{transparent:true,opacity:.76});
  for(let i=-3;i<=3;i++)put(parent,mesh(new T.BoxGeometry(.19,.008,.04),teeMat),h.tee[0]+i*.27,.009,h.tee[1]+.32);
  if(h.obstacle){
    const {a,b,r}=h.obstacle,dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    const foot=new T.Shape();foot.moveTo(-len/2,-r);foot.lineTo(len/2,-r);foot.absarc(len/2,0,r,-Math.PI/2,Math.PI/2,false);
    foot.lineTo(-len/2,r);foot.absarc(-len/2,0,r,Math.PI/2,Math.PI*1.5,false);
    const geo=new T.ExtrudeGeometry(foot,{depth:.19,bevelEnabled:true,bevelSize:.035,bevelThickness:.03,bevelSegments:5,curveSegments:24});
    geo.rotateX(-Math.PI/2);const m=mesh(geo,cream);m.rotation.y=-Math.atan2(dz,dx);m.castShadow=true;put(parent,m,(a[0]+b[0])/2,.03,(a[1]+b[1])/2);
    const stones=rocks(1.34,39); const box=new T.Box3().setFromObject(stones),size=box.getSize(V());
    stones.scale.set((len+r*1.5)/size.x,.82/size.y,(r*1.45)/size.z);
    stones.rotation.y=m.rotation.y;put(parent,stones,m.position.x,.22,m.position.z);
  }
}
function flag(parent,h,index) {
  const height=2.8;
  const pole=mesh(new T.CylinderGeometry(.032,.042,height,24),white);pole.castShadow=true;put(parent,pole,h.cup[0],height/2-.18,h.cup[1]);
  for(let i=0;i<4;i++)put(parent,mesh(new T.CylinderGeometry(.043,.043,.22,18),deep),h.cup[0],.25+i*.51,h.cup[1]);
  put(parent,mesh(new T.SphereGeometry(.078,24,16),cream),h.cup[0],height-.14,h.cup[1]);
  const image=painted(256,144,(c,w,h)=>{
    c.fillStyle='#ff6652';c.fillRect(0,0,w,h);c.fillStyle='#fff4d8';c.fillRect(9,0,4,h);c.font='bold 77px Arial';c.fillText('0'+(index+1),59,101);
  });
  const geo=new T.PlaneGeometry(1.4,.77,24,8);geo.translate(.7,-.385,0);
  const m=mesh(geo,mat('white',{map:image,side:T.DoubleSide}));put(parent,m,h.cup[0],height-.22,h.cup[1]);return m;
}
function beachDetails(g) {
  const props=[];
  const soft=painted(64,64,(c)=>{const grad=c.createRadialGradient(32,32,2,32,32,32);grad.addColorStop(0,'rgba(89,67,43,.3)');grad.addColorStop(1,'rgba(140,88,58,0)');c.fillStyle=grad;c.fillRect(0,0,64,64);});
  const ao=new T.MeshBasicMaterial({map:soft,transparent:true,depthWrite:false});
  function placeProp(obj,x,z,size,y=-.432,angle=0) {
    obj.rotation.y=angle;put(g,obj,x,y,z);props.push({obj,box:new T.Box3().setFromObject(obj)});const shadow=mesh(new T.PlaneGeometry(size,size*.78),ao);
    shadow.rotation.x=-Math.PI/2;put(g,shadow,x,-.408,z);return obj;
  }
  placeProp(palm(5.15,12),-3.65,-4.72,2.25,-.48);
  placeProp(palm(3.65,84),-4.8,-3.5,1.85,-.49,1.7);
  placeProp(palm(4.8,73),4.5,1.65,2.0,-.45,.8);
  placeProp(planting(1.7,72),-3.95,-4.05,2.1);
  placeProp(planting(1.45,13),4.45,2.05,1.85);
  placeProp(planting(1.2,28),2.22,6.05,1.6);
  placeProp(planting(1.27,12),3.7,-4.35,1.8);
  placeProp(rocks(1.6,53),-3.95,3.15,1.9);
  placeProp(rocks(1.32,9),3.5,-4.82,1.6);
  placeProp(rocks(.86,61),1.9,6.8,1.1);
  placeProp(beachSet(12),-4.15,.24,2.9,-.43,-1.75);
  // Tiny coral sea stars on the wet sand.
  const star=new T.Shape();for(let i=0;i<10;i++){const a=i*Math.PI/5,r=i%2?.085:.25;star[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r);}
  star.closePath();const st=new T.ExtrudeGeometry(star,{depth:.035,bevelThickness:.02,bevelSize:.022,bevelSegments:3});
  st.rotateX(-Math.PI/2);for(const [x,z,y] of [[3.7,5.62,-.46],[-5.65,2.8,-.63],[-1.5,7.66,-.52]])put(g,mesh(st,coral),x,y,z);
  return props;
}
function makeWater(scene) {
  const water=new T.ShaderMaterial({uniforms:{time:{value:0}},vertexShader:`
    varying vec3 vWorld;
    void main(){vec4 wp=modelMatrix*vec4(position,1.);vWorld=wp.xyz;gl_Position=projectionMatrix*viewMatrix*wp;}`,
    fragmentShader:`
    varying vec3 vWorld; uniform float time;
    float wave(vec2 p){return sin(p.x*1.81+p.y*.83+time*.58)+.67*sin(p.y*2.71-p.x*.52-time*.49)+.31*sin(p.x*3.37-p.y*1.25+time*.41);}
    void main(){
      vec2 p=vWorld.xz; vec2 q=p/vec2(6.7,9.25);float a=atan(q.y,q.x);
      float shore=length(q)/(1.+.068*sin(3.*a+.8)+.048*cos(5.*a-.5)+.023*sin(7.*a+.3));
      vec3 deep=vec3(.043,.638,.72), shallow=vec3(.27,.82,.79), beach=vec3(.67,.91,.79);
      float depth=smoothstep(1.13,2.8,shore);
      vec3 col=mix(shallow,deep,depth*.88);
      col=mix(beach,col,smoothstep(1.015,1.35,shore));
      col+=.026*sin(p.x*.19+p.y*.11)+.015*sin(p.y*.55-p.x*.21);
      vec2 jig=.29*vec2(sin(p.y*.96+time*.38),cos(p.x*.77+time*.32));
      float line=abs(wave(p*1.32+jig));float caustic=(1.-smoothstep(.017,.12,line))*(.45+.55*smoothstep(-.7,.8,sin(p.x+p.y*.42)));
      col+=vec3(.10,.12,.08)*caustic*(1.-.75*depth);
      float d=shore+.007*sin(a*29.+time)+.003*sin(a*73.-time*1.4);
      float edge=1.-smoothstep(.003,.012,abs(d-(1.052+.007*sin(time*1.3))));
      float foam=(1.-smoothstep(.001,.006,abs(d-(1.109+.009*sin(time+a*6.)))))*smoothstep(-.25,.75,sin(a*11.+time*.6));
      col=mix(col,vec3(.91,1.,.92),edge*.92+foam*.62);
      float fleck=pow(max(0.,sin(2.7*p.x+.7*p.y+time*.35)*sin(p.y*7.-p.x*.41-time*.7)),28.);
      col+=vec3(.22,.21,.13)*fleck;
      float fog=1.-exp(-.009*max(0.,length(p)-24.));col=mix(col,vec3(.74,.92,.94),fog);
      gl_FragColor=vec4(col,1.);
    }`});
  const sea=mesh(new T.PlaneGeometry(1200,1200),water);sea.rotation.x=-Math.PI/2;put(scene,sea,0,-1.36,0);return water;
}
function distant(scene,x,z,scale,seed) {
  const g=new T.Group();island(g,4,2.7,seed);put(g,palm(4.15,seed),-.6,-.44,.2);put(g,palm(2.85,seed+4),1.6,-.45,-.4);
  put(g,rocks(2.2,seed+1),-1.8,-.46,-.3);put(g,planting(1.65,seed+3),.4,-.45,.2);
  g.scale.setScalar(scale);put(scene,g,x,-1.36+1.28*scale,z);
}
function sailboat(scene) {
  const g=new T.Group(), hull=mesh(new T.SphereGeometry(1,32,16),cream);hull.scale.set(.49,.24,1.3);put(g,hull,0,.08,0);
  put(g,mesh(new T.CylinderGeometry(.025,.035,2.7,10),wood),0,1.43,0);
  function sail(coords,material) {
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));geo.computeVertexNormals();g.add(mesh(geo,material));
  }
  sail([0,.62,.05, 0,2.71,.05, .16,.62,1.06],mat('#fff2c7',{side:T.DoubleSide}));
  sail([0,.57,-.04, 0,2.36,-.04, .12,.57,-.9],mat('#ff7d66',{side:T.DoubleSide}));
  g.rotation.y=-.78;g.scale.setScalar(.88);return put(scene,g,1.04,-1.28,-15.4);
}
export class World {
  constructor(canvas) {
    this.canvas=canvas;this.renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));
    this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=T.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate=false;this.renderer.shadowMap.needsUpdate=true;
    this.renderer.outputColorSpace=T.SRGBColorSpace;
    this.scene=new T.Scene();this.scene.background=new T.Color('#b9edf1');this.scene.fog=new T.FogExp2('#c2e9e5',.009);
    this.camera=new T.PerspectiveCamera(36,1,.08,650);this.target=V();this.eye=V();
    const hemi=new T.HemisphereLight('#fffae8','#8fd8d2',1.95);this.scene.add(hemi);
    const sun=new T.DirectionalLight('#fff1cf',2.26);put(this.scene,sun,-12,23,8);sun.castShadow=true;
    sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12,near:.2,far:53});
    sun.shadow.bias=-.0003;sun.shadow.normalBias=.018;this.scene.add(sun.target);
    this.water=makeWater(this.scene);
    const land=new T.Group();this.scene.add(land);island(land,6.7,9.25);this.props=beachDetails(land);
    this.sight=new T.Ray();this.sightHit=V();
    distant(this.scene,-20,-3,.78,7);distant(this.scene,16,-38,1.45,17);distant(this.scene,-32,13,1.3,30);
    distant(this.scene,37,4,1.65,9);
    for(const [x,y,z,s] of [[-30,8,-47,4],[8,10,-62,5],[42,8,-63,6]])put(this.scene,cloud(s,s),x,y,z);
    this.boat=sailboat(this.scene);
    this.layouts=[];this.flags=[];holes.forEach((h,i)=>{const g=new T.Group();course(g,h);this.flags.push(flag(g,h,i));this.scene.add(g);this.layouts.push(g);g.visible=i===0;});
    const dimples=ballTexture();this.balls=['#fffdf1','#ffa83f'].map(color=>{
      const m=mesh(new T.SphereGeometry(RADIUS,48,32),mat(color,{map:dimples,bumpMap:dimples,bumpScale:.012,roughness:.34}));this.scene.add(m);return m;
    });
    this.shades=this.balls.map(()=>{const m=mesh(new T.CircleGeometry(RADIUS*.98,32),new T.MeshBasicMaterial({color:'#294d27',transparent:true,opacity:.27,depthWrite:false}));m.rotation.x=-Math.PI/2;this.scene.add(m);return m;});
    this.putter=new T.Group();this.scene.add(this.putter);
    const head=mesh(new T.CapsuleGeometry(.071,.39,8,20),mat('#334a47',{metalness:.45,roughness:.26}));head.rotation.z=Math.PI/2;head.scale.z=1.28;put(this.putter,head,0,.10,0);
    const line=mesh(new T.BoxGeometry(.025,.016,.11),cream);put(this.putter,line,0,.168,0);
    const shaft=new T.CurvePath();shaft.add(new T.LineCurve3(V(-.15,.12,0),V(-.57,1.78,.22)));
    this.putter.add(mesh(new T.TubeGeometry(shaft,1,.026,12,false),mat('#dce8e0',{metalness:.4,roughness:.25})));
    const handle=new T.LineCurve3(V(-.49,1.47,.178),V(-.64,2.05,.258));this.putter.add(mesh(new T.TubeGeometry(handle,1,.046,16,false),deep));
    this.dots=[];const dotMat=new T.MeshBasicMaterial({color:'#fffee5',transparent:true,opacity:.78});
    for(let i=0;i<10;i++){const m=mesh(new T.CircleGeometry(.035,16),dotMat);m.rotation.x=-Math.PI/2;this.scene.add(m);this.dots.push(m);}
    this.hole=0;this.orbit=.66;this.dragOrbit=0;this.game=false;this.overview=false;this.snap=true;
    this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(canvas.parentElement);this.resize();
  }
  resize(){const r=this.canvas.parentElement.getBoundingClientRect();this.w=Math.max(1,r.width);this.h=Math.max(1,r.height);this.renderer.setSize(this.w,this.h,false);this.camera.aspect=this.w/this.h;this.camera.updateProjectionMatrix();this.snap=true;}
  select(index) {if(this.hole===index)return;this.hole=index;this.layouts.forEach((g,i)=>g.visible=i===index);this.renderer.shadowMap.needsUpdate=true;}
  render(time,dt,s,aim,swing) {
    const h=holes[this.hole], menu=!this.game,overview=menu||this.overview;
    const b=s?.balls[s.turn] || {x:h.tee[0],z:h.tee[1]}, narrow=this.w<700;
    const f=V(Math.sin(aim),0,-Math.cos(aim)),r=V(Math.cos(aim),0,Math.sin(aim));
    const target=V(),eye=V();let offsetX=0,offsetY=0;
    if(overview){
      const a=this.orbit+this.dragOrbit, aspect=this.w/this.h;
      const dist=menu?(narrow?Math.max(24,24.7/aspect):Math.max(24.3,30/aspect)):Math.max(21.5,20/aspect);
      target.set(0,.5,0);eye.set(Math.sin(a)*dist*.82,dist*.62,Math.cos(a)*dist*.82);
      if(menu){offsetX=narrow?0:-.175;offsetY=narrow?-.16:.045;}
    }else{
      const ball=V(b.x,0,b.z), roll=s.phase==='rolling';
      if(roll){
        target.set(b.x*.5,.1,b.z*.55);
        eye.copy(target).addScaledVector(r,-9.4).addScaledVector(f,-3.7);eye.y=9.4;
      }else{
        target.copy(ball).addScaledVector(f,.86);
        eye.copy(target).addScaledVector(r,-3.18);eye.y=5.65;
      }
      offsetY=-.015;
    }
    this.camera.setViewOffset(this.w,this.h,this.w*offsetX,this.h*offsetY,this.w,this.h);
    const blend=this.snap?1:1-Math.exp(-dt*(overview?4.2:8));
    this.eye.lerp(eye,blend);this.target.lerp(target,blend);this.camera.position.copy(this.eye);this.camera.lookAt(this.target);this.snap=false;
    // Close stances can place the camera inside a palm canopy. Keep the
    // sightline to the ball clear while retaining the rest of the beach.
    const toBall=V(b.x,RADIUS,b.z).sub(this.eye), ballDistance=toBall.length();
    this.sight.set(this.eye,toBall.normalize());
    this.props.forEach(({obj,box})=>{
      obj.visible=overview || !(box.containsPoint(this.eye) || (this.sight.intersectBox(box,this.sightHit)&&this.sightHit.distanceTo(this.eye)<ballDistance));
    });
    this.balls.forEach((m,i)=>{
      const ball=s?.balls[i] || (i===0?{x:h.tee[0],z:h.tee[1]}:null);
      m.visible=!!ball && !ball.done;this.shades[i].visible=m.visible;
      if(!m.visible)return;
      const dest=V(ball.x,RADIUS,ball.z);const travel=dest.clone().sub(m.position);
      if(travel.length()<1){m.rotation.x+=travel.z/RADIUS;m.rotation.z-=travel.x/RADIUS;}
      m.position.copy(dest);this.shades[i].position.set(ball.x,.012,ball.z);
    });
    const ready=!!s&&s.phase==='ready'&&!overview;this.putter.visible=ready;
    this.dots.forEach((m,i)=>{m.visible=!!s&&s.phase==='ready';if(m.visible)m.position.set(b.x+f.x*(.4+i*.22),.012,b.z+f.z*(.4+i*.22));});
    if(ready){
      this.putter.position.set(b.x,0,b.z).addScaledVector(f,-.24-(swing?.back||0)).addScaledVector(r,swing?.offset||0);
      this.putter.rotation.y=-aim-(swing?.face||0);this.putter.position.y=Math.min(.18,(swing?.back||0)**2*.065);
    }
    const flagMesh=this.flags[this.hole],arr=flagMesh.geometry.attributes.position;
    for(let i=0;i<arr.count;i++){const x=arr.getX(i);arr.setZ(i,x*(.12*Math.sin(x*5-time*2.5)+.055*Math.cos(x*8-time*1.9)));}arr.needsUpdate=true;
    this.water.uniforms.time.value=time;this.boat.rotation.z=Math.sin(time*.8)*.04;this.boat.position.y=-1.28+Math.sin(time)*.045;
    this.renderer.render(this.scene,this.camera);
  }
}
