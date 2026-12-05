import {World} from './world.js';
import {holes,newRound,nextHole,strike,step,clamp,STROKE_LIMIT} from './course.js';
import {Room,validCode} from './network.js?rooms=2';

const $=id=>document.getElementById(id), icon=name=>'<svg aria-hidden="true"><use href="#i-'+name+'"/></svg>';
const canvas=$('world'),dialog=$('modal'),content=$('modal-content'),keys=new Set();
let world;
try{world=new World(canvas);}catch(error){console.error(error);$('graphics-error').hidden=false;$('solo').disabled=$('online').disabled=true;}
let state=null,mode='club',role=0,preview=0,aim=0,baseAim=0,trim=0,stroke=null,orbitDrag=null;
let modalKind='',feedbackTime=0,lock=false,lastStateKey='',remoteBalls=null,awaitingState=false;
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
  cancelInput();modalKind=kind;content.innerHTML=html;$('modal-close').hidden=!closable;
  dialog.setAttribute('aria-label',content.querySelector('h2')?.textContent||'Palm Putt');
  if(!dialog.open)dialog.showModal();
}
function closeModal(force=false){
  if(!force && $('modal-close').hidden)return;
  if(!force && modalKind==='room' && mode==='club')room.close();
  if(dialog.open)dialog.close();modalKind='';
}
$('modal-close').onclick=()=>closeModal();dialog.addEventListener('cancel',e=>{e.preventDefault();closeModal();});
dialog.addEventListener('click',e=>{if(e.target===dialog){const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)closeModal();}});
const eyebrow=t=>'<div class="eyebrow"><span class="tiny-line"></span>'+t+'</div>';
function showHelp(){
  openModal('help',eyebrow('SWING GUIDE')+'<h2>Find your stroke.</h2><div class="swing-demo" aria-hidden="true"><i class="demo-ball"></i><i class="demo-club"></i></div>'+
    '<ol class="instructions"><li><strong>Line up.</strong> The view looks over your shoulder. Use A / D or the aim buttons to line up the dotted guide. V shows the whole hole.</li>'+
    '<li><strong>Draw back and strike.</strong> Hold the left mouse button on the green. Move right at least a finger-width, then sweep left through your starting point. Impact speed sets the pace.</li>'+
    '<li><strong>Work the face.</strong> Curving your backswing opens or closes the face. Your approach angle and face angle set launch and sidespin. The wheel or Q / E fine-tunes the face.</li></ol>'+
    '<p class="note">Keep the return pass near the ball. An off-centre sweep can miss. In a shared round, take one stroke each until both balls are finished.</p><button class="button primary" id="help-done">Got it</button>');
  $('help-done').onclick=()=>closeModal();
}
$('help-open').onclick=showHelp;
function selectHole(i){preview=i;world?.select(i);document.querySelectorAll('.hole-card').forEach((el,j)=>{el.classList.toggle('selected',j===i);el.setAttribute('aria-pressed',String(j===i));});}
document.querySelectorAll('.hole-card').forEach((el,i)=>{
  el.onclick=()=>selectHole(i);const c=el.querySelector('canvas').getContext('2d'),h=holes[i];
  c.fillStyle=i?'#f0d1a6':'#a4d9c0';c.fillRect(0,0,160,112);
  c.save();c.translate(79,56);c.rotate(.98);c.scale(8.2,8.2);
  const path=new Path2D();h.boundary.forEach(([x,z],j)=>path[j?'lineTo':'moveTo'](x,z));path.closePath();
  c.lineJoin='round';c.strokeStyle=i?'#e2b17e':'#e3dd99';c.lineWidth=2.2;c.stroke(path);c.strokeStyle='#fff3ca';c.lineWidth=1.2;c.stroke(path);
  c.fillStyle=i?'#81b977':'#71af7a';c.fill(path);c.save();c.clip(path);c.fillStyle='#ffffff24';
  for(let z=-9;z<9;z+=2.7)c.fillRect(-5,z,10,1.35);c.restore();
  if(i){c.fillStyle='#9d927e';c.beginPath();c.ellipse(.1,0,1.05,.52,.2,0,Math.PI*2);c.fill();}
  c.fillStyle='#365e44';c.beginPath();c.arc(...h.cup,.32,0,Math.PI*2);c.fill();c.fillStyle='white';c.beginPath();c.arc(...h.tee,.26,0,Math.PI*2);c.fill();
  c.translate(...h.cup);c.rotate(-.98);c.strokeStyle='#385548';c.lineWidth=.19;c.beginPath();c.moveTo(0,0);c.lineTo(0,-2.5);c.stroke();c.fillStyle='#f06f50';c.beginPath();c.moveTo(0,-2.5);c.lineTo(1.8,-2.05);c.lineTo(0,-1.55);c.fill();c.restore();
});
function feedback(text,ms=2700){$('feedback').textContent=text;feedbackTime=performance.now()+ms;}
function cancelInput(){
  if(stroke && canvas.hasPointerCapture(stroke.id))canvas.releasePointerCapture(stroke.id);
  stroke=null;orbitDrag=null;keys.clear();
  if(state?.phase==='ready'&&state.turn===role)$('instruction').textContent='Hold, draw right, swing left';
}
function startRound(count,myRole=0){
  if(!world)return;closeModal(true);mode=count===2?'online':'solo';role=myRole;
  state=newRound(count);world.game=true;world.overview=false;world.select(0);world.snap=true;
  document.body.classList.add('playing');document.body.classList.remove('overview');$('game-hud').hidden=$('stroke-bar').hidden=false;
  canvas.setAttribute('aria-label','Putting green. Hold, draw the mouse right, then swing left to hit the ball.');
  $('view').lastElementChild.textContent='Course view';remoteBalls=null;lastStateKey='';lock=false;awaitingState=false;
  acc=0;clock=performance.now();feedback('');syncUI();wakeAudio();
}
function clubhouse(){
  room.close();closeModal(true);cancelInput();state=null;mode='club';role=0;world.game=false;world.overview=false;world.snap=true;
  world.select(preview);document.body.classList.remove('playing','overview');$('view').lastElementChild.textContent='Course view';$('game-hud').hidden=$('stroke-bar').hidden=true;
  canvas.setAttribute('aria-label','Interactive 3D mini golf course. Drag to orbit the preview.');remoteBalls=null;lock=false;awaitingState=false;
}
function leave(){
  if(!state){closeModal();return;}
  openModal('leave',eyebrow('CLUBHOUSE')+'<h2>Leave this round?</h2><p>'+ (mode==='online'?'Leaving closes the room for both players.':'Your current round will end.')+'</p><button id="stay" class="button primary">Keep playing</button><button id="leave" class="button secondary">Leave round</button>');
  $('stay').onclick=()=>{closeModal();if(state.phase==='score')roundScore();};$('leave').onclick=clubhouse;
}
$('brand').onclick=$('nav-play').onclick=leave;$('solo').onclick=()=>startRound(1);
function scoreTable(scores,balls=null,activeHole=-1){
  const cols=scores.length;let html='<table><thead><tr><th>Hole</th><th>Par</th><th>'+(cols===1?'You':'Host')+'</th>'+(cols===2?'<th>Guest</th>':'')+'</tr></thead><tbody>';
  holes.forEach((h,i)=>{html+='<tr><td>'+h.name+'</td><td>'+h.par+'</td>'+scores.map((p,j)=>'<td>'+(p[i]??(i===activeHole&&balls?balls[j].strokes:'—'))+'</td>').join('')+'</tr>';});
  return html+'<tr><td>Total</td><td>5</td>'+scores.map((p,j)=>'<td>'+p.reduce((a,n)=>a+(n||0),activeHole>=0&&p[activeHole]==null&&balls?balls[j].strokes:0)+'</td>').join('')+'</tr></tbody></table>';
}
function totals(){return state.scores.map(row=>row.reduce((a,n)=>a+(n||0),0));}
function roundScore(){
  const last=state.hole===1, scores=totals(), guest=mode==='online'&&role===1;
  let title=last?'Round complete.':'Hole complete.';
  if(last && state.count===2)title=scores[0]===scores[1]?'A tied round.':scores[role]<scores[1-role]?'You win!':'Your friend wins!';
  if(last){saved={scores:state.scores.map(r=>[...r])};try{localStorage.setItem('palm-putt-score',JSON.stringify(saved));}catch{}}
  let detail=state.balls.some(b=>!b.sunk)?'<p class="note">The stroke cap is '+STROKE_LIMIT+' per hole.</p>':'';
  openModal('round-score',eyebrow(last?'COCONUT COVE · FINAL SCORE':'COCONUT COVE · HOLE 01')+'<h2>'+title+'</h2>'+scoreTable(state.scores)+detail+
    (guest?'<p class="note">Waiting for the host to '+(last?'start a rematch.':'open hole two.')+'</p>':'<button id="advance" class="button primary">'+(last?'Play again':'Play Pebble Pass')+'</button>')+
    (last?'<button class="button secondary" id="end-round">Back to clubhouse</button>':''),false);
  if($('advance'))$('advance').onclick=()=>{if(last){startRound(state.count,role);broadcast('reset');}else{nextHole(state);closeModal(true);syncUI();broadcast();}};
  if($('end-round'))$('end-round').onclick=clubhouse;
}
$('score-open').onclick=()=>{
  const scores=state?.scores||saved?.scores;
  openModal('scorecard',eyebrow('COCONUT COVE')+'<h2>Scorecard</h2>'+(scores?scoreTable(scores,state?.balls,state?.hole)+'<p class="note">'+(state?'Current round':'Last completed round')+'</p>':
    scoreTable([[null,null]])+'<p class="note">Play a round to record your first score.</p>'));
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
function broadcast(type='state'){if(mode==='online'&&role===0)room.send({type,state});}
const room=new Room({
  waiting(code){
    openModal('room',eyebrow('ROOM OPEN')+'<h2>Invite your friend.</h2><p>Share the link or room code. The round starts when your friend joins.</p><div class="room-code">'+code+'</div><div class="link-field"><label for="invite-link">Invite link</label><input id="invite-link" readonly></div><button id="copy-invite" class="button primary">'+icon('copy')+'Copy invite link</button><p class="sub-status" role="status">Waiting for a second player…</p>');
    const url=new URL(location.href);url.searchParams.set('rooms','2');url.hash='room='+code;$('invite-link').value=url.href;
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
      if(state?.phase==='ready' && state.turn!==role && d.serial===state.serial &&
         ['aim','back','offset','face'].every(k=>Number.isFinite(d[k]))){
        friendStance={aim:d.aim,back:clamp(d.back,-.5,2),offset:clamp(d.offset,-.63,.63),face:clamp(d.face,-.78,.78)};
        refreshReadings();
      }
      return;
    }
    if(role===0 && mode==='online' && d.type==='shot'){
      if(d.serial===state.serial && strike(state,1,d.shot)){tone(880,.07);syncUI();broadcast();}else broadcast();
      return;
    }
    if((role!==1&&!awaitingState)||!['state','reset'].includes(d.type)||!validSnapshot(d.state))return;
    if(awaitingState||d.type==='reset'||!state)startRound(2,1);
    if(d.state.serial<state.serial)return;
    const was=state.phase,changing=state.hole!==d.state.hole;
    state=d.state;lock=false;if(changing){closeModal(true);world.snap=true;}
    if(was==='ready'&&state.phase==='rolling')tone(875,.075);
    if(was==='rolling'&&state.phase!=='rolling'&&state.balls.some(b=>b.sunk))tone(660,.12);
    syncUI();
  },
  error(msg,retryCode){awaitingState=false;if(state && mode==='online'){openModal('disconnected',eyebrow('CONNECTION CLOSED')+'<h2>Room closed.</h2><p id="net-error"></p><button class="button primary" id="back-home">Back to clubhouse</button>',false);$('net-error').textContent=msg;$('back-home').onclick=clubhouse;}
    else onlineModal(retryCode,msg);}
});
function validSnapshot(s){
  return s && s.count===2 && [0,1].includes(s.hole)&&[0,1].includes(s.turn)&&['ready','rolling','score'].includes(s.phase)&&Number.isSafeInteger(s.serial)
    &&Array.isArray(s.balls)&&s.balls.length===2&&s.balls.every(b=>b&&['x','z','vx','vz','spin','strokes'].every(k=>Number.isFinite(b[k])))
    &&Array.isArray(s.scores)&&s.scores.length===2&&s.scores.every(r=>Array.isArray(r)&&r.length===2&&r.every(n=>n===null||Number.isInteger(n)&&n>=0&&n<=STROKE_LIMIT))
    &&(!s.last||['aim','speed','face','path','spin'].every(k=>Number.isFinite(s.last[k])));
}
function canSwing(){return state && state.phase==='ready' && state.turn===role && !dialog.open && !world.overview && !lock;}
function syncUI(){
  if(!state)return;
  const key=[state.hole,state.turn,state.serial,state.phase].join('/');
  if(key===lastStateKey)return;lastStateKey=key;
  friendStance=null;stanceKey='';
  const h=holes[state.hole],b=state.balls[state.turn];world.select(state.hole);
  $('hole-index').textContent='HOLE 0'+(state.hole+1)+' / 02  ·  PAR '+h.par;$('hole-title').textContent=h.name;
  $('range').textContent=Math.hypot(h.cup[0]-b.x,h.cup[1]-b.z).toFixed(1)+' m to cup';
  const turn=state.turn===role?'Your turn':'Friend’s turn';
  $('status').textContent=state.phase==='rolling'?'Ball in motion':state.phase==='score'?'Hole finished':turn+' · Stroke '+(b.strokes+1);
  if(state.phase==='ready'){
    aim=baseAim=Math.atan2(h.cup[0]-b.x,b.z-h.cup[1]);trim=0;stroke=null;
    $('instruction').textContent=state.turn===role?'Hold, draw right, swing left':'Your friend is putting';
    $('stroke-hint').textContent=state.turn===role?'Cross your starting point to strike.':'Watch their ball from the course view.';
  }
  if(state.phase==='rolling'){$('instruction').textContent='Ball in motion';$('stroke-hint').textContent='The next stroke begins when the ball stops.';}
  if(state.last){$('speed-reading').textContent=state.last.speed.toFixed(1)+' m/s';document.documentElement.style.setProperty('--power',(state.last.speed/9.5*100)+'%');
    const spin=state.last.spin;$('spin-reading').textContent=Math.abs(spin)<.18?'Straight roll':Math.abs(spin).toFixed(1)+' rad/s · '+(spin<0?'left':'right')+' spin';}
  else{$('speed-reading').textContent='0.0 m/s';$('spin-reading').textContent='Ready to swing';document.documentElement.style.setProperty('--power','0%');}
  if(state.phase==='score'){roundScore();tone(690,.14);tone(880,.16,.06,.14);}
  refreshReadings();
}
function refreshReadings(){
  const rad=state?.phase==='rolling'&&state.last?state.last.face:(friendStance?.face??stroke?.face??trim), deg=Math.round(rad*180/Math.PI);
  $('face-reading').textContent=deg===0?'Square':Math.abs(deg)+'° '+(deg>0?'open':'closed');
  document.documentElement.style.setProperty('--pos',(50+clamp(rad/.78,-1,1)*47)+'%');
  const shownAim=friendStance?.aim??aim;
  const delta=Math.round(Math.atan2(Math.sin(shownAim-baseAim),Math.cos(shownAim-baseAim))*180/Math.PI);
  $('aim-reading').textContent=(delta>0?'+':'')+delta+'°';
}
function adjustAim(n){if(!state||state.turn!==role||state.phase!=='ready'||stroke||dialog.open)return;aim+=n;refreshReadings();}
$('aim-left').onclick=()=>adjustAim(-Math.PI/90);$('aim-right').onclick=()=>adjustAim(Math.PI/90);
function toggleView(){if(!state||dialog.open)return;cancelInput();world.overview=!world.overview;document.body.classList.toggle('overview',world.overview);$('view').lastElementChild.textContent=world.overview?'Putting view':'Course view';}
$('view').onclick=toggleView;
window.addEventListener('keydown',e=>{
  if(dialog.open)return;const k=e.key.toLowerCase();if(!state)return;
  if(['a','d','arrowleft','arrowright','q','e','v'].includes(k)){e.preventDefault();keys.add(k);}
  if(k==='v'&&!e.repeat)toggleView();
});window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
window.addEventListener('blur',cancelInput);document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelInput();});
canvas.addEventListener('wheel',e=>{if(!canSwing())return;e.preventDefault();trim=clamp(trim-Math.sign(e.deltaY)*Math.PI/180,-.52,.52);refreshReadings();},{passive:false});
canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0 || !e.isPrimary || !world)return;wakeAudio();
  if(!state||world.overview){orbitDrag={id:e.pointerId,x:e.clientX,angle:world.dragOrbit};canvas.setPointerCapture(e.pointerId);return;}
  if(!canSwing())return;
  canvas.setPointerCapture(e.pointerId);stroke={id:e.pointerId,x:e.clientX,y:e.clientY,start:e.timeStamp,back:0,offset:0,face:trim,
    peak:0,atPeak:0,prev:{x:0,y:0,t:e.timeStamp},history:[{x:0,y:0,t:e.timeStamp}]};
  $('instruction').textContent='Draw the club right';
});
function sample(e){
  const s=stroke;if(!s||s.id!==e.pointerId)return;
  const x=e.clientX-s.x,y=e.clientY-s.y,t=e.timeStamp,prev=s.prev;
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
    if(mode==='online'&&role===1){lock=true;room.send({type:'shot',serial:state.serial,shot});}
    else if(strike(state,role,shot)){tone(920,.08,.085);syncUI();broadcast();}
    return;
  }
  const now={x,y,t};
  if(x>=prev.x && x>=s.peak-.01)s.history=[now];
  else s.history.push(now);
  s.prev=now;while(s.history.length>2&&s.history[1].t<t-140)s.history.shift();
  $('instruction').textContent=s.peak>=19?'Swing left through the ball':'Draw the club right';refreshReadings();
}
canvas.addEventListener('pointermove',e=>{
  if(orbitDrag&&e.pointerId===orbitDrag.id){world.dragOrbit=orbitDrag.angle-(e.clientX-orbitDrag.x)*.007;return;}
  if(!stroke)return;
  const all=e.getCoalescedEvents?.()||[];for(const v of all)sample(v);sample(e);
});
function endPointer(){
  const id=stroke?.id??orbitDrag?.id;stroke=null;orbitDrag=null;
  if(id!==undefined&&canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
  if(state && state.phase==='ready'&&state.turn===role)$('instruction').textContent='Hold, draw right, swing left';refreshReadings();
}
canvas.addEventListener('pointerup',e=>{if(stroke)sample(e);endPointer();});
canvas.addEventListener('pointercancel',endPointer);canvas.addEventListener('lostpointercapture',()=>{if(stroke||orbitDrag)endPointer();});
function frame(now){
  const elapsed=Math.max(0,(now-clock)/1000),dt=Math.min(.08,elapsed);clock=now;
  if(feedbackTime&&now>feedbackTime){$('feedback').textContent='';feedbackTime=0;}
  if(state && role===0 && state.phase==='rolling' && (mode==='solo'||room.active)){
    acc+=Math.min(.5,elapsed);
    while(acc>=1/120 && state.phase==='rolling'){const ev=step(state,1/120);acc-=1/120;if(ev==='rail')tone(195,.06,.04);if(ev==='cup')tone(470,.12);}
    if(state.phase!=='rolling'){acc=0;syncUI();broadcast();}
    else if(now-networkTime>65){broadcast();networkTime=now;}
  }else acc=0;
  if(state&&canSwing()&&!stroke&&keys.size){
    const direction=Number(keys.has('d')||keys.has('arrowright'))-Number(keys.has('a')||keys.has('arrowleft'));adjustAim(direction*dt*.83);
    trim=clamp(trim+(Number(keys.has('e'))-Number(keys.has('q')))*dt*.45,-.52,.52);refreshReadings();
  }
  if(mode==='online'&&room.active&&state.phase==='ready'&&state.turn===role&&now-stanceTime>75){
    stanceTime=now;
    const pose={aim,back:stroke?.back||0,offset:stroke?.offset||0,face:stroke?.face??trim};
    const key=Object.values(pose).map(v=>Math.round(v*1000)).join('/');
    if(key!==stanceKey){room.send({type:'stance',serial:state.serial,...pose});stanceKey=key;}
  }
  let display=state;
  if(state&&role===1){
    if(!remoteBalls)remoteBalls=state.balls.map(b=>({...b}));
    remoteBalls=state.balls.map((b,i)=>{const old=remoteBalls[i],k=state.phase==='rolling'?1-Math.exp(-dt*24):1;return {...b,x:old.x+(b.x-old.x)*k,z:old.z+(b.z-old.z)*k};});
    display={...state,balls:remoteBalls};
  }
  if(display?.phase==='rolling'&&now-rangeTime>150){
    const b=display.balls[display.turn],cup=holes[display.hole].cup;
    $('range').textContent=Math.hypot(cup[0]-b.x,cup[1]-b.z).toFixed(1)+' m to cup';rangeTime=now;
  }
  const viewAim=state?.phase==='rolling'?state.last.aim:(friendStance?.aim??aim);
  world?.render(now/1000,dt,display,viewAim,friendStance||stroke||{face:trim});
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
const invite=new URLSearchParams(location.hash.slice(1)).get('room')?.toUpperCase();
if(world&&invite)onlineModal(validCode(invite)?invite:'',validCode(invite)?'':'This invite code is incomplete. Ask your friend for the room code.');
