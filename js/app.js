import {World} from './world.js?v=6';
import {newRound,nextHole,strike,acceptGuestShot,step,clamp,STROKE_LIMIT,STEP,SOUNDS} from './course.js?v=6';
import {HOLE_COUNT,generateCourse,generateExpeditionCourse,generateAdventureCourse,generateClassicCourse} from './layouts.js?v=6';
import {deckRings} from './hazards.js?v=6';
import {platformAt} from './platforms.js?v=6';
import {installMouseLook} from './mouse-look.js?v=6';
import {swingAxes,strokeDelta,gestureLabels} from './stance.js?v=6';
import {scoreTable} from './scorecard.js?v=6';
import {Room,validCode} from './network.js?rooms=6';
import {installInspection} from './inspection.js?v=6';

const $=id=>document.getElementById(id), icon=name=>'<svg aria-hidden="true"><use href="#i-'+name+'"/></svg>';
const canvas=$('world'),dialog=$('modal'),content=$('modal-content'),keys=new Set();
function freshSeed(previous){
  const seed=crypto.getRandomValues(new Uint32Array(1))[0];
  return seed===previous?(seed+1)>>>0:seed;
}
let courseSeed=freshSeed(),holes=generateCourse(courseSeed),world;
try{world=new World(canvas,holes);}catch(error){console.error(error);$('graphics-error').hidden=false;$('solo').disabled=$('online').disabled=true;}
let state=null,mode='club',role=0,preview=0,aim=0,baseAim=0,trim=0,stroke=null;
let cancelInspection=()=>{},mouseLook,viewHole=-1,snapshotAt=0;
let modalKind='',feedbackTime=0,pendingShot=null,lastStateKey='',remoteBalls=null,awaitingState=false,scoreShown='';
let muted=true,ctx=null,saved=null,networkTime=0,clock=performance.now(),acc=0;
let friendStance=null,stanceTime=0,stanceKey='',rangeTime=0;
try{muted=localStorage.getItem('palm-putt-audio')!=='on';saved=JSON.parse(localStorage.getItem('palm-putt-score')||'null');}catch{}
function tone(hz,length=.12,volume=.08,delay=0,type='sine'){
  if(muted||!ctx)return;
  const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+delay;
  o.type=type;o.frequency.setValueAtTime(hz,t);o.frequency.exponentialRampToValueAtTime(hz*.8,t+length);
  g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(volume,t+.007);g.gain.exponentialRampToValueAtTime(.001,t+length);
  o.connect(g).connect(ctx.destination);o.start(t);o.stop(t+length+.02);
}
function wakeAudio(){if(muted)return;try{ctx??=new AudioContext();if(ctx.state==='suspended')ctx.resume().catch(()=>{});}catch{}}
function soundButton(){const text=muted?'Turn sound on':'Mute sound';$('sound').innerHTML=icon(muted?'muted':'sound');$('sound').title=text;$('sound').setAttribute('aria-label',text);$('sound').setAttribute('aria-pressed',String(!muted));}
$('sound').onclick=()=>{muted=!muted;try{localStorage.setItem('palm-putt-audio',muted?'off':'on');}catch{}wakeAudio();tone(620);soundButton();};soundButton();
function openModal(kind,html,closable=true){
  modalKind=kind;mouseLook?.release();cancelInput();dialog.classList.toggle('score-dialog',kind==='scorecard'||kind==='round-score');content.innerHTML=html;$('modal-close').hidden=!closable;
  dialog.setAttribute('aria-label',content.querySelector('h2')?.textContent||'Palm Putt');
  if(!dialog.open)dialog.showModal();
}
function closeModal(force=false){
  if(!force && $('modal-close').hidden)return;
  const resumeScore=!force && modalKind==='leave' && state?.phase==='score';
  if(!force && modalKind==='room' && mode==='club')room.close();
  if(dialog.open)dialog.close();modalKind='';
  if(resumeScore)roundScore();
  else if(!force && state && navigator.userActivation?.isActive)mouseLook.capture();
}
$('modal-close').onclick=()=>closeModal();dialog.addEventListener('cancel',e=>{e.preventDefault();closeModal();});
dialog.addEventListener('click',e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)closeModal();}});
const eyebrow=t=>'<div class="eyebrow"><span class="tiny-line"></span>'+t+'</div>';
function showHelp(){
  openModal('help',eyebrow('SWING GUIDE')+'<h2>Find your stroke.</h2><div class="swing-demo" aria-hidden="true"><i class="demo-ball"></i><i class="demo-club"></i></div>'+
    '<ol class="instructions"><li><strong>Read the green.</strong> Move your mouse to look around the ball. Scroll to zoom, press C for elevation contours, and use A / D to change your aim. F points the putter where you’re looking.</li>'+
    '<li><strong>Hold and swing.</strong> Hold the left button to plant your stance. Draw away from the dotted line, then sweep through your starting point along it. From behind the ball, draw down and swing up. From its left side, draw right and swing left.</li>'+
    '<li><strong>Shape your shot.</strong> Your speed through impact controls distance. Curving the backswing turns the club face. The direction of your return adds spin. Q / E trims the face.</li></ol>'+
    '<p class="note">Tab opens or closes the scorecard. Esc releases the mouse. On touchscreens, drag to look, pinch to zoom, or hold still briefly to start a putt.</p><button class="button primary" id="help-done">Got it</button>');
  $('help-done').onclick=()=>closeModal();
}
$('help-open').onclick=showHelp;
const numberLabel=i=>String(i+1).padStart(2,'0');
function selectHole(i){
  preview=i;world?.select(i);
  const first=i-i%2;
  $('guide-range').textContent=numberLabel(first)+'–'+numberLabel(first+1)+' / '+HOLE_COUNT;
  $('guide-prev').disabled=first===0;$('guide-next').disabled=first+2>=HOLE_COUNT;
  $('course-par').textContent='Par '+holes.reduce((n,h)=>n+h.par,0);
  document.querySelectorAll('.hole-card').forEach((el,j)=>{
    const index=first+j,h=holes[index];
    el.dataset.hole=index;el.onclick=()=>selectHole(index);
    el.classList.toggle('selected',index===i);el.setAttribute('aria-pressed',String(index===i));
    el.querySelector('.card-num').textContent='HOLE '+numberLabel(index)+' · PAR '+h.par;
    el.querySelector('strong').textContent=h.name;el.querySelector('.card-sub').textContent=h.description;
    drawMap(el.querySelector('canvas').getContext('2d'),h,index);
  });
}
$('guide-prev').onclick=()=>selectHole(Math.max(0,preview-preview%2-2));
$('guide-next').onclick=()=>selectHole(Math.min(HOLE_COUNT-2,preview-preview%2+2));
function drawMap(c,h,i){
  c.fillStyle=i%2?'#f0d1a6':'#a4d9c0';c.fillRect(0,0,160,112);
  const a=.98,cs=Math.cos(a),sn=Math.sin(a);
  const px=h.boundary.map(([x,z])=>x*cs-z*sn),py=h.boundary.map(([x,z])=>x*sn+z*cs);
  const x0=Math.min(...px),x1=Math.max(...px),y0=Math.min(...py),y1=Math.max(...py);
  const scale=Math.min(142/(x1-x0),91/(y1-y0));
  c.save();c.translate(80-scale*(x0+x1)/2,57-scale*(y0+y1)/2);c.scale(scale,scale);c.rotate(a);
  const path=new Path2D();
  for(const ring of deckRings(h)){ring.forEach(([x,z],j)=>path[j?'lineTo':'moveTo'](x,z));path.closePath();}
  c.lineJoin='round';c.strokeStyle=i?'#e2b17e':'#e3dd99';c.lineWidth=2.2;c.stroke(path);c.strokeStyle='#fff3ca';c.lineWidth=1.2;c.stroke(path);
  c.fillStyle=i?'#81b977':'#71af7a';c.fill(path);c.save();c.clip(path);c.fillStyle='#ffffff24';
  for(let z=-40;z<40;z+=2.7)c.fillRect(-26,z,52,1.35);c.restore();
  for(const p of h.platforms||[]){
    c.beginPath();p.ring.forEach(([x,z],i)=>i?c.lineTo(x,z):c.moveTo(x,z));c.closePath();
    c.fillStyle='#a8ce85';c.strokeStyle='#507b65';c.lineWidth=.3;c.fill();c.stroke();
  }
  c.lineCap='round';c.strokeStyle='#938773';
  for(const o of h.obstacles){c.lineWidth=o.r*2;c.beginPath();c.moveTo(...o.a);c.lineTo(...o.b);c.stroke();}
  for(const tube of h.tubes||[]){
    c.lineWidth=tube.radius*2;c.strokeStyle='#32868b';c.beginPath();
    tube.points.forEach(([x,y,z],j)=>j?c.lineTo(x,z):c.moveTo(x,z));c.stroke();
  }
  for(const ramp of h.ramps||[]){
    c.save();c.translate(ramp.x,ramp.z);c.rotate(ramp.angle);c.fillStyle='#ecb45c';
    c.fillRect(-ramp.width*.42,-ramp.length,ramp.width*.84,ramp.length);c.restore();
  }
  for(const m of h.movers||[]){
    c.save();c.translate(m.x,m.z);c.rotate(m.angle);c.lineWidth=m.r*2;
    c.strokeStyle='#b74e42';c.beginPath();c.moveTo(-m.half,0);c.lineTo(m.half,0);c.stroke();c.restore();
  }
  for(const d of h.devices||[]){
    c.save();c.translate(d.x,d.z);c.rotate(d.angle);
    c.fillStyle=d.kind==='portal'?'#9d3e8e':d.kind==='belt'?'#bc7728':'#2387a1';
    if(d.kind==='belt')c.fillRect(-d.width/2,-d.length/2,d.width,d.length);
    else{c.beginPath();c.arc(0,0,d.r,0,2*Math.PI);c.fill();}
    c.restore();
  }
  c.fillStyle='#365e44';c.beginPath();c.arc(...h.cup,.32,0,Math.PI*2);c.fill();c.fillStyle='white';c.beginPath();c.arc(...h.tee,.26,0,Math.PI*2);c.fill();
  c.translate(...h.cup);c.rotate(-.98);c.strokeStyle='#385548';c.lineWidth=.19;c.beginPath();c.moveTo(0,0);c.lineTo(0,-2.5);c.stroke();c.fillStyle='#f06f50';c.beginPath();c.moveTo(0,-2.5);c.lineTo(1.8,-2.05);c.lineTo(0,-1.55);c.fill();c.restore();
}
selectHole(1);
function loadCourse(seed){
  if(seed===courseSeed)return;
  courseSeed=seed;holes=generateCourse(seed);world.setCourse(holes);
}
function feedback(text,ms=2700){$('feedback').textContent=text;feedbackTime=performance.now()+ms;}
function cancelInput(){
  stroke=null;cancelInspection();keys.clear();
  if(state?.balls[role]?.phase==='ready')updateGesture();
}
function axes(){return swingAxes(aim,world.inspectYaw,world.viewPitch??world.inspectPitch);}
function updateGesture(){
  if(!world||!state||state.balls[role]?.phase!=='ready'||stroke)return;
  const labels=gestureLabels(axes()), text='Draw '+labels.back+' · swing '+labels.through;
  if($('instruction').textContent!==text)$('instruction').textContent=text;
}
function captureHint(locked=mouseLook?.locked(),fallback=mouseLook?.fallback){
  $('capture-hint').textContent=matchMedia('(pointer: coarse)').matches?'Drag to look · Hold to putt':
    locked?'Mouse to look · Tab for scores · Esc for cursor':fallback?'Mouse to look · Hold to putt · Tab for scores':'Click green to capture mouse · Tab for scores';
}
function startRound(count,myRole=0,seed=courseSeed){
  if(!world)return;closeModal(true);mode=count===2?'online':'solo';role=myRole;
  loadCourse(seed);state=newRound(count,seed,holes);world.game=true;viewHole=-1;world.select(0);world.snap=true;
  document.body.classList.add('playing');$('game-hud').hidden=$('stroke-bar').hidden=false;
  canvas.setAttribute('aria-label','Putting green. Move the mouse to look. Hold the left button and swing along the dotted putting line.');
  captureHint();remoteBalls=null;lastStateKey='';pendingShot=null;awaitingState=false;
  friendStance=null;stanceKey='';scoreShown='';
  acc=0;clock=performance.now();feedback('');syncUI();wakeAudio();
  if(navigator.userActivation?.isActive)mouseLook.capture();
}
function clubhouse(){
  room.close();closeModal(true);cancelInput();state=null;mode='club';role=0;world.game=false;mouseLook.release();world.snap=true;
  loadCourse(freshSeed(courseSeed));selectHole(0);document.body.classList.remove('playing');$('game-hud').hidden=$('stroke-bar').hidden=true;
  canvas.setAttribute('aria-label','Interactive 3D mini golf course. Drag to orbit the preview.');remoteBalls=null;pendingShot=null;awaitingState=false;
}
function leave(){
  if(!state){closeModal();return;}
  openModal('leave',eyebrow('CLUBHOUSE')+'<h2>Leave this round?</h2><p>'+ (mode==='online'?'Leaving closes the room for both players.':'Your current round will end.')+'</p><button id="stay" class="button primary">Keep playing</button><button id="leave" class="button secondary">Leave round</button>');
  $('stay').onclick=()=>closeModal();$('leave').onclick=clubhouse;
}
$('brand').onclick=$('nav-play').onclick=leave;$('solo').onclick=()=>startRound(1);
function roundScore(){
  const last=state.hole===HOLE_COUNT-1, guest=mode==='online'&&role===1;
  const totals=state.scores.map(row=>row.reduce((a,n)=>a+(n||0),0));
  let title=last?'Round complete.':'Hole complete.';
  if(last && state.count===2)title=totals[0]===totals[1]?'A tied round.':totals[role]<totals[1-role]?'You win!':'Your friend wins!';
  if(last){saved={version:6,seed:state.seed,scores:state.scores.map(r=>[...r])};try{localStorage.setItem('palm-putt-score',JSON.stringify(saved));}catch{}}
  const detail=state.balls.some(b=>!b.sunk)?'<p class="note">The stroke cap is '+STROKE_LIMIT+' per hole.</p>':'';
  const next=last?'Play a new course':'Play hole '+numberLabel(state.hole+1);
  openModal('round-score',eyebrow(last?'COCONUT COVE · FINAL SCORE':'COCONUT COVE · HOLE '+numberLabel(state.hole))+
    '<h2>'+title+'</h2>'+scoreTable(holes,state.scores,state.balls,state.hole,!last)+detail+
    (guest?'<p class="note">Waiting for the host to '+(last?'start a new round.':'open the next hole.')+'</p>':'<button id="advance" class="button primary">'+next+'</button>')+
    '<button class="button secondary" id="end-round">'+(last?'Back to clubhouse':'Leave round')+'</button>',false);
  if($('advance'))$('advance').onclick=()=>{
    if(last){startRound(state.count,role,freshSeed(courseSeed));broadcast('reset');}
    else if(nextHole(state,holes)){closeModal(true);world.snap=true;syncUI();broadcast();}
    mouseLook.capture();
  };
  $('end-round').onclick=last?clubhouse:leave;
}
$('score-open').onclick=()=>{
  let layout=holes, scores=state?.scores;
  if(!scores && Array.isArray(saved?.scores) && saved.scores.length>=1 && saved.scores.length<=2){
    const legacy=saved.seed===undefined;
    const length=legacy?2:HOLE_COUNT;
    if((legacy||Number.isInteger(saved.seed))&&saved.scores.every(r=>Array.isArray(r)&&r.length===length&&r.every(n=>Number.isInteger(n)&&n>=0&&n<=STROKE_LIMIT))){
      const courseForSave=saved.version===6?generateCourse:saved.version===5?generateExpeditionCourse:saved.version===4?generateAdventureCourse:generateClassicCourse;
      layout=legacy?[{name:'Palm Straight',par:2},{name:'Pebble Pass',par:3}]:courseForSave(saved.seed);
      scores=saved.scores;
    }
  }
  openModal('scorecard',eyebrow('COCONUT COVE')+'<h2>Scorecard</h2>'+scoreTable(layout,scores||[Array(layout.length).fill(null)],state?.balls,state?.hole)+
    '<p class="note">'+(state?'Current round':scores?'Last completed round':'Play a round to record your first score.')+'</p>');
  if(state)content.querySelector('.current-hole')?.scrollIntoView({block:'nearest',inline:'nearest'});
};
function onlineModal(prefill='',problem=''){
  if(location.protocol==='file:'){
    openModal('file-room',eyebrow('ONLINE ROUND')+'<h2>Share a web link.</h2><p>Upload the game to GitHub Pages and open the published link to create a room your friend can reach. You can play solo from this file now.</p><button class="button primary" id="local-solo">Play solo</button>');
    $('local-solo').onclick=()=>startRound(1);return;
  }
  openModal('room',eyebrow('TWO-PLAYER ROUND')+'<h2>Play with a friend.</h2><p>Create a private room and share its invite link, or enter your friend’s room code.</p>'+
    '<button class="button primary" id="host-room">'+icon('friends')+'Create room</button><form id="join-form" class="room-field"><label for="room-input">Join a room</label><div class="room-row"><input id="room-input" placeholder="8-letter code" maxlength="8" autocomplete="off" spellcheck="false" required aria-label="Room code"><button class="button secondary">Join</button></div></form><p id="room-note" class="sub-status" role="status"></p>');
  $('room-input').value=prefill;$('room-note').textContent=problem;
  $('host-room').onclick=()=>connect('');$('join-form').onsubmit=e=>{e.preventDefault();const code=$('room-input').value.toUpperCase().trim();if(validCode(code))connect(code);else $('room-note').textContent='Enter the eight characters from your friend’s invite.';};
}
$('online').onclick=()=>onlineModal();
function connect(code){
  openModal('room',eyebrow('ONLINE ROOM')+'<h2>'+(code?'Joining room…':'Opening room…')+'</h2><p class="sub-status" role="status">Connecting to the room relay…</p>');
  room.open(code);
}
function broadcast(type='state',ack){if(mode==='online'&&role===0)room.send({type,state,ack});}
const room=new Room({
  resync(){broadcast('reset');},
  waiting(code){
    openModal('room',eyebrow('ROOM OPEN')+'<h2>Invite your friend.</h2><p>Share the link or room code. The round starts when your friend joins.</p><div class="room-code">'+code+'</div><div class="link-field"><label for="invite-link">Invite link</label><input id="invite-link" readonly></div><button id="copy-invite" class="button primary">'+icon('copy')+'Copy invite link</button><p class="sub-status" role="status">Waiting for a second player…</p>');
    const url=new URL(location.href);url.searchParams.set('rooms','6');url.hash='room='+code;$('invite-link').value=url.href;
    if(['localhost','127.0.0.1','[::1]'].includes(location.hostname))content.querySelector('.sub-status').textContent='Local test room. For a friend on another computer, create the room from your published site.';
    $('copy-invite').onclick=async()=>{try{await navigator.clipboard.writeText(url.href);$('copy-invite').textContent='Link copied';}catch{$('invite-link').select();$('copy-invite').textContent='Press Ctrl+C to copy';}};
  },
  progress(note){
    const status=content.querySelector('.sub-status');
    if(status)status.textContent=note;
  },
  paused(note){
    openModal('reconnecting',eyebrow('ONLINE ROOM')+'<h2>Round paused.</h2><p class="sub-status" role="status"></p><button class="button secondary" id="back-home">Leave round</button>',false);
    content.querySelector('.sub-status').textContent=note;
    $('back-home').onclick=clubhouse;
  },
  connected(id,resuming){
    if(id===1){awaitingState=true;return;}
    if(resuming && state){
      if(modalKind==='reconnecting')closeModal(true);
      if(state.phase==='score')roundScore();
    }else startRound(2,0);
    broadcast('reset');
  },
  message(d){
    if(d.type==='stance'){
      const other=state?.balls[1-role];
      if(other?.phase==='ready' && d.seed===state.seed && d.hole===state.hole && d.strokes===other.strokes &&
         ['aim','back','offset','face'].every(k=>Number.isFinite(d[k]))){
        friendStance={strokes:d.strokes,hole:d.hole,aim:d.aim,back:clamp(d.back,-.5,2),offset:clamp(d.offset,-.63,.63),face:clamp(d.face,-.78,.78)};
      }
      return;
    }
    if(role===0 && mode==='online' && d.type==='sync-request'){broadcast('reset');return;}
    if(role===0 && mode==='online' && d.type==='shot'){
      const ack={seed:d.seed,hole:d.hole,number:d.number};
      if(acceptGuestShot(state,d,holes)){syncUI();tone(735,.065,.045);}
      broadcast('state',ack);
      return;
    }
    if((role!==1&&!awaitingState)||!['state','reset'].includes(d.type)||!validSnapshot(d.state))return;
    const incoming=d.state,newCourse=!state||incoming.seed!==state.seed;
    if(newCourse){
      if(!awaitingState && d.type!=='reset')return;
      startRound(2,1,incoming.seed);
    }else{
      if(incoming.serial<state.serial)return;
      if(awaitingState){
        awaitingState=false;pendingShot=null;remoteBalls=null;stanceKey='';
        if(modalKind==='reconnecting')closeModal(true);
        if(incoming.phase==='score')scoreShown='';
      }
    }
    const was=state.balls[1].phase,changing=state.hole!==incoming.hole;
    if(state.balls[1].warps!==incoming.balls[1].warps)world.snap=true;
    state=incoming;snapshotAt=performance.now();
    if(pendingShot && (changing || state.balls[1].strokes>=pendingShot.number ||
       (d.ack?.number===pendingShot.number && d.ack.seed===pendingShot.seed && d.ack.hole===pendingShot.hole)))pendingShot=null;
    if(changing){closeModal(true);world.snap=true;remoteBalls=null;friendStance=null;}
    if(was==='ready'&&state.balls[1].phase==='moving')tone(875,.075);
    syncUI();
  },
  error(msg,retryCode){awaitingState=false;if(state && mode==='online'){openModal('disconnected',eyebrow('CONNECTION CLOSED')+'<h2>Room closed.</h2><p id="net-error"></p><button class="button primary" id="back-home">Back to clubhouse</button>',false);$('net-error').textContent=msg;$('back-home').onclick=clubhouse;}
    else onlineModal(retryCode,msg);}
});
function validSnapshot(s){
  return s && s.count===2 && Number.isInteger(s.seed)&&s.seed>=0&&s.seed<=0xffffffff &&
    Number.isInteger(s.hole)&&s.hole>=0&&s.hole<HOLE_COUNT && Number.isFinite(s.time)&&s.time>=0 && ['play','score'].includes(s.phase)&&Number.isSafeInteger(s.serial) &&
    Array.isArray(s.balls)&&s.balls.length===2&&s.balls.every(b=>b&&['ready','moving','done'].includes(b.phase)&&
      ['x','y','z','vx','vy','vz','spin'].every(k=>Number.isFinite(b[k])) && Number.isInteger(b.strokes)&&b.strokes>=0&&b.strokes<=STROKE_LIMIT&&
      (!b.last||['aim','speed','face','path','spin'].every(k=>Number.isFinite(b.last[k])))) &&
    Array.isArray(s.scores)&&s.scores.length===2&&s.scores.every(r=>Array.isArray(r)&&r.length===HOLE_COUNT&&r.every(n=>n===null||Number.isInteger(n)&&n>=0&&n<=STROKE_LIMIT));
}
function nextTarget(h,b){
  let best=Infinity, next=h.cup;
  const deck=platformAt(h,b.x,b.z);
  if(deck?.role==='cup')return h.cup;
  for(const route of h.routes||[]){
    // A lie beside a high green still needs a ramp. Search only the portion
    // of each route on this level, then aim through the ramp when lined up.
    let first=1,last=route.length-1;
    for(let i=1;i<route.length;i++){
      const mark=route[i];
      if(mark.kind!=='staging'||mark.rampIndex===undefined)continue;
      const ramp=h.ramps[mark.rampIndex],pad=h.platforms[ramp.platformIndex];
      const reached=pad ? deck && deck.top>=pad.top : b.z<=h.crossings.find(c=>c.rampIndex===mark.rampIndex)?.farZ;
      if(reached)first=i+2;
      else {last=i;break;}
    }
    for(let i=first;i<=last;i++){
      const a=route[i-1],p=route[i],dx=p.x-a.x,dz=p.z-a.z;
      const t=clamp(((b.x-a.x)*dx+(b.z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
      const distance=Math.hypot(b.x-a.x-t*dx,b.z-a.z-t*dz);
      if(distance>=best)continue;
      best=distance;
      const close=Math.hypot(b.x-p.x,b.z-p.z)<1.05;
      const target=close&&i+1<route.length?route[i+1]:p;
      next=[target.x,target.z];
      if(p.kind==='staging'&&p.rampIndex!==undefined&&close){
        const r=h.ramps[p.rampIndex];
        next=[b.x+Math.sin(r.angle),b.z-Math.cos(r.angle)];
      }
    }
  }
  return next;
}
function canSwing(){return state?.balls[role]?.phase==='ready' && !dialog.open && !pendingShot;}
function syncUI(){
  if(!state)return;
  const h=holes[state.hole], b=state.balls[role], other=state.balls[1-role];
  world.select(state.hole);
  $('friend-status').hidden=!other;
  if(other){
    const ballName=role===0?'Amber':'Pearl';
    const activity=other.done?(other.sunk?'in the cup':'stroke cap'):other.phase==='moving'?'rolling':'putting';
    const label='Friend · '+ballName+' · '+activity;
    if($('friend-status').textContent!==label)$('friend-status').textContent=label;
    if(friendStance && (friendStance.hole!==state.hole || friendStance.strokes!==other.strokes))friendStance=null;
  }
  const key=[state.seed,state.hole,b.phase,b.strokes].join('/');
  if(key!==lastStateKey){
    lastStateKey=key;stanceKey='';
    const route=$('route-tip');route.textContent=h.description;route.hidden=!h.description;
    $('hole-index').textContent='HOLE '+numberLabel(state.hole)+' / '+HOLE_COUNT+'  ·  PAR '+h.par;$('hole-title').textContent=h.name;
    $('range').textContent=Math.hypot(h.cup[0]-b.x,h.cup[1]-b.z).toFixed(1)+' m to cup';
    $('status').style.setProperty('--ball-color',role===1?'#ffac36':'#fffbeb');
    $('status').textContent=b.done?(b.sunk?'Holed in '+b.strokes:'Stroke cap reached'):b.phase==='moving'?'Your ball is rolling':'Your ball · Stroke '+(b.strokes+1);
    if(b.phase==='ready'){
      const target=nextTarget(h,b);
      aim=baseAim=Math.atan2(target[0]-b.x,b.z-target[1]);trim=0;
      if(viewHole!==state.hole){world.resetStance(aim);viewHole=state.hole;}
      cancelInput();
      $('stroke-hint').textContent=matchMedia('(pointer: coarse)').matches?'Hold still, then draw and swing':'Hold left button to putt · A / D to aim';
      if(b.recovered)feedback((b.recovered==='water'?'Splash':'Out of play')+' · back to your previous lie.');
    }else if(b.phase==='moving'){
      if(stroke)cancelInput();
      $('instruction').textContent='Ball in motion';$('stroke-hint').textContent='Putt again when your ball stops.';
    }else{
      $('instruction').textContent=b.sunk?'In the cup':'Stroke cap reached';
      $('stroke-hint').textContent=other&&!other.done?'Your friend is finishing the hole.':'Hole complete.';
    }
    if(b.last){
      $('speed-reading').textContent=b.last.speed.toFixed(1)+' m/s';document.documentElement.style.setProperty('--power',(b.last.speed/9.5*100)+'%');
      const spin=b.last.spin;$('spin-reading').textContent=Math.abs(spin)<.18?'Straight roll':Math.abs(spin).toFixed(1)+' rad/s · '+(spin<0?'left':'right')+' spin';
    }else{$('speed-reading').textContent='0.0 m/s';$('spin-reading').textContent='Ready to swing';document.documentElement.style.setProperty('--power','0%');}
    refreshReadings();
  }
  if(modalKind==='scorecard'&&state.phase==='play'){
    const card=content.querySelector('.golf-card');
    const scoresKey=JSON.stringify([state.hole,state.scores,state.balls.map(b=>b.strokes)]);
    if(card && card.dataset.scores!==scoresKey){
      card.outerHTML=scoreTable(holes,state.scores,state.balls,state.hole);
      content.querySelector('.golf-card').dataset.scores=scoresKey;
    }
  }
  const scoreKey=state.seed+'/'+state.hole;
  if(state.phase==='score' && scoreShown!==scoreKey){
    scoreShown=scoreKey;roundScore();tone(690,.14);tone(880,.16,.06,.14);
  }
}
function refreshReadings(){
  const b=state?.balls[role];
  const rad=b?.phase==='moving'&&b.last?b.last.face:(stroke?.face??trim),deg=Math.round(rad*180/Math.PI);
  $('face-reading').textContent=deg===0?'Square':Math.abs(deg)+'° '+(deg>0?'open':'closed');
  document.documentElement.style.setProperty('--pos',(50+clamp(rad/.78,-1,1)*47)+'%');
  const delta=Math.round(Math.atan2(Math.sin(aim-baseAim),Math.cos(aim-baseAim))*180/Math.PI);
  $('aim-reading').textContent=(delta>0?'+':'')+delta+'°';
}
function adjustAim(n){if(state?.balls[role]?.phase!=='ready'||stroke||dialog.open||pendingShot)return;aim+=n;refreshReadings();}
$('aim-left').onclick=()=>adjustAim(-Math.PI/90);$('aim-right').onclick=()=>adjustAim(Math.PI/90);
const inspecting=()=>world && !dialog.open && !state;
cancelInspection=installInspection(canvas,world,inspecting);
window.addEventListener('keydown',e=>{
  const k=e.key.toLowerCase();
  if(k==='tab'&&state&&(!dialog.open||modalKind==='scorecard')&&!e.ctrlKey&&!e.altKey&&!e.metaKey){
    e.preventDefault();
    if(!e.repeat){if(dialog.open)closeModal();else $('score-open').click();}
    return;
  }
  if(dialog.open)return;
  if(inspecting()){
    const arrows={arrowleft:[-22,0],arrowright:[22,0],arrowup:[0,-22],arrowdown:[0,22]};
    if(arrows[k]){e.preventDefault();world.dragInspection(...arrows[k],e.shiftKey);}
    if(k==='home'){e.preventDefault();world.resetInspection();}
    if(['=','+','-'].includes(k)){e.preventDefault();world.zoomInspection(k==='-'?1.15:1/1.15);}
    return;
  }
  if(!state)return;
  if(['a','d','arrowleft','arrowright','q','e'].includes(k)){e.preventDefault();keys.add(k);}
  if(k==='f'&&!e.repeat&&canSwing()&&!stroke){aim=-world.inspectYaw;refreshReadings();}
  if(k==='home'&&!stroke){e.preventDefault();world.resetStance(aim);}
  if(k==='c'&&!e.repeat){world.showContours=!world.showContours;feedback('Elevation contours '+(world.showContours?'on':'off'));}
});
window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
window.addEventListener('blur',cancelInput);
document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelInput();});
function beginStroke(t){
  wakeAudio();if(!canSwing())return;
  stroke={axes:axes(),back:0,offset:0,face:trim,peak:0,atPeak:0,prev:{x:0,y:0,t},history:[{x:0,y:0,t}]};
  $('instruction').textContent='Draw '+gestureLabels(stroke.axes).back;
}
function sample(dxScreen,dyScreen,t){
  const s=stroke;if(!s)return;
  const delta=strokeDelta(s.axes,dxScreen,dyScreen),prev=s.prev,x=prev.x+delta.back,y=prev.y+delta.side;
  if(t<prev.t)return;
  if(x>s.peak){s.peak=x;s.atPeak=y;}
  s.back=clamp(x*.009,-.5,2.0);s.offset=clamp(-y*.005,-.63,.63);
  // The virtual wrist retains the backswing orientation. The return path is
  // measured independently over recent samples, so a cut can generate spin.
  s.face=clamp(trim-.57*Math.atan2(s.atPeak,Math.max(27,s.peak))-.0035*y,-.78,.78);
  if(s.peak>=19 && x<=0 && prev.x>0){
    const f=prev.x/(prev.x-x), impactY=prev.y+(y-prev.y)*f, impactT=prev.t+(t-prev.t)*f;
    const hist=[...s.history,{x:0,y:impactY,t:impactT}];
    // Interpolate the start of the final 60 ms, even for sparse mouse events.
    const boundary=Math.max(hist[0].t,impactT-60);let i=0;
    while(i<hist.length-2 && hist[i+1].t<=boundary)i++;
    const a=hist[i],b=hist[i+1],u=clamp((boundary-a.t)/Math.max(.01,b.t-a.t),0,1);
    const fromX=a.x+(b.x-a.x)*u,fromY=a.y+(b.y-a.y)*u;
    const dx=Math.max(0,fromX),dy=fromY-impactY,seconds=Math.max(.004,(impactT-boundary)/1000);
    const path=clamp(Math.atan2(dy,Math.max(1,dx)),-.95,.95);
    const face=clamp(trim-.57*Math.atan2(s.atPeak,Math.max(27,s.peak))-.0035*impactY,-.78,.78);
    const speed=clamp(Math.hypot(dx,dy)/seconds*.0082*(1-.17*Math.min(1,Math.abs(impactY)/43)),.35,9.5);
    if(Math.abs(impactY)>43){feedback('Missed the ball · keep the return closer to your starting line.');endPointer();return;}
    const shot={aim,face,path,speed};endPointer();
    if(mode==='online'&&role===1){pendingShot={seed:state.seed,hole:state.hole,number:state.balls[1].strokes+1};room.send({type:'shot',...pendingShot,shot});}
    else if(strike(state,role,shot,holes[state.hole])){tone(920,.08,.085);syncUI();broadcast();}
    return;
  }
  const now={x,y,t};
  if(x>=prev.x && x>=s.peak-.01)s.history=[now];
  else s.history.push(now);
  s.prev=now;while(s.history.length>2&&s.history[1].t<t-140)s.history.shift();
  const labels=gestureLabels(s.axes);
  $('instruction').textContent=s.peak>=19?'Swing '+labels.through+' through the ball':'Draw '+labels.back;refreshReadings();
}
function endPointer(){
  stroke=null;updateGesture();refreshReadings();
}
mouseLook=installMouseLook(canvas,{
  enabled:()=>!!state&&!dialog.open&&world.game,
  look:(dx,dy)=>world.dragInspection(dx,dy),
  zoom:factor=>world.zoomInspection(factor),
  begin:beginStroke,move:sample,end:endPointer,hint:captureHint
});
function frame(now){
  const elapsed=Math.max(0,(now-clock)/1000),dt=Math.min(.08,elapsed);clock=now;
  if(feedbackTime&&now>feedbackTime){$('feedback').textContent='';feedbackTime=0;}
  if(awaitingState&&room.active&&now-networkTime>1600){
    room.send({type:'sync-request'});networkTime=now;
  }
  const rolling=state?.balls.some(b=>b.phase==='moving');
  if(state?.phase==='play' && role===0 && (rolling||holes[state.hole].movers?.length) && (mode==='solo'||room.active)){
    const oldSerial=state.serial;let events=0;
    acc+=Math.min(.5,elapsed);
    while(acc>=STEP){events|=step(state,holes[state.hole],STEP);acc-=STEP;}
    if(events&SOUNDS.rail)tone(195,.06,.04);
    if(events&SOUNDS.device)tone(620,.14,.06);
    if(events&SOUNDS.cup)tone(470,.12);
    if(oldSerial!==state.serial)syncUI();
    if(oldSerial!==state.serial || now-networkTime>(rolling?65:400)){broadcast();networkTime=now;}
  }else acc=0;
  if(state&&canSwing()&&!stroke&&keys.size){
    const direction=Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'));adjustAim(direction*dt*.83);
    trim=clamp(trim+(Number(keys.has('e'))-Number(keys.has('q')))*dt*.45,-.52,.52);refreshReadings();
  }
  if(mode==='online'&&room.active&&state.balls[role].phase==='ready'&&now-stanceTime>75){
    stanceTime=now;
    const pose={aim,back:stroke?.back||0,offset:stroke?.offset||0,face:stroke?.face??trim};
    const key=Object.values(pose).map(v=>Math.round(v*1000)).join('/');
    if(key!==stanceKey){room.send({type:'stance',seed:state.seed,hole:state.hole,strokes:state.balls[role].strokes,...pose});stanceKey=key;}
  }
  let display=state;
  if(state&&role===1){
    if(!remoteBalls)remoteBalls=state.balls.map(b=>({...b}));
    remoteBalls=state.balls.map((b,i)=>{const old=remoteBalls[i],k=b.phase==='moving'&&old.warps===b.warps?1-Math.exp(-dt*24):1;return {...b,x:old.x+(b.x-old.x)*k,y:old.y+(b.y-old.y)*k,z:old.z+(b.z-old.z)*k};});
    const extrapolate=room.active&&state.phase==='play'?Math.min(.5,(now-snapshotAt)/1000):0;
    display={...state,time:state.time+Math.max(0,extrapolate),balls:remoteBalls};
  }
  if(display?.balls[role]?.phase==='moving'&&now-rangeTime>150){
    const b=display.balls[role],cup=holes[display.hole].cup;
    $('range').textContent=Math.hypot(cup[0]-b.x,cup[1]-b.z).toFixed(1)+' m to cup';rangeTime=now;
  }
  const mine=state?.balls[role],viewAim=mine?.phase==='moving'&&mine.last?mine.last.aim:aim;
  world?.render(now/1000,dt,display,viewAim,stroke||{face:trim},role,friendStance);
  if(state&&!stroke)updateGesture();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
const invite=new URLSearchParams(location.hash.slice(1)).get('room')?.toUpperCase();
if(world&&invite)onlineModal(validCode(invite)?invite:'',validCode(invite)?'':'This invite code is incomplete. Ask your friend for the room code.');
