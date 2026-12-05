// GitHub Pages serves these files. PeerServer Cloud introduces the two browsers.
// A deployment with its own TURN service can pass short-lived ICE credentials
// from its credential endpoint here before opening a room.
export const iceServers = [{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'}];
const PREFIX='palmputt-cove-v1-', ABC='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const validCode=code=>/^[A-HJ-NP-Z2-9]{8}$/.test(code);
function makeCode(){return Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>ABC[n%32]).join('');}
const messages={
  'peer-unavailable':'That room could not be found. Check the code and make sure your friend still has the room open.',
  'network':'The room service lost its connection. Check your internet connection and try again.',
  'unavailable-id':'That room code is already in use. Create a new room.',
  'browser-incompatible':'This browser needs WebRTC data channels to play online. Try a recent desktop browser.'
};
export class Room {
  constructor(events){this.events=events;this.peer=null;this.connection=null;this.epoch=0;}
  close(){
    this.epoch++;clearTimeout(this.timer);clearTimeout(this.lossTimer);
    this.connection?.close();this.peer?.destroy();this.connection=null;this.peer=null;this.active=false;
  }
  open(joinCode=''){
    this.close();
    const epoch=this.epoch,current=()=>this.epoch===epoch;
    this.host=!joinCode;this.code=joinCode||makeCode();
    const fail=msg=>{if(!current())return;this.close();this.events.error(msg);};
    const timeout=()=>fail('The browsers could not connect. Check the room code, try another network, or configure a TURN relay for restricted networks.');
    if(!window.Peer){fail('The multiplayer library did not load. Reload the page to try again.');return;}
    let peer;
    try{peer=new window.Peer(this.host?PREFIX+this.code:undefined,{secure:true,config:{iceServers},debug:0});}
    catch{fail('This browser could not start WebRTC. Open the game over HTTPS in a recent desktop browser.');return;}
    this.peer=peer;
    this.timer=setTimeout(()=>fail('The room service did not respond. Check your connection and try again.'),20000);
    const attach=conn=>{
      this.connection=conn;
      clearTimeout(this.timer);this.timer=setTimeout(timeout,25000);
      conn.on('open',()=>{
        if(!current())return;
        clearTimeout(this.timer);this.active=true;
        this.events.connected(this.host?0:1);
      });
      conn.on('data',data=>{
        if(!current()||!data||typeof data!=='object')return;
        if(data.type==='busy'){fail('This room already has two players. Create a new room to play.');return;}
        this.events.message(data);
      });
      conn.on('close',()=>fail('Your friend left the room or the connection closed. Create a new room to play another round.'));
      conn.on('error',()=>fail('The connection to your friend was interrupted. Reopen the room and try again.'));
      const pc=conn.peerConnection;
      pc?.addEventListener('connectionstatechange',()=>{
        if(!current())return;
        if(pc.connectionState==='failed') fail('The direct connection failed. A different network or a TURN relay may be needed.');
        if(pc.connectionState==='disconnected'){
          clearTimeout(this.lossTimer);this.lossTimer=setTimeout(()=>{if(pc.connectionState!=='connected')timeout();},10000);
        }
      });
    };
    peer.on('open',()=>{
      if(!current())return;clearTimeout(this.timer);
      if(this.host){this.events.waiting(this.code);return;}
      attach(peer.connect(PREFIX+this.code,{reliable:true,serialization:'json',metadata:{game:'cove-1'}}));
    });
    peer.on('connection',conn=>{
      if(!current())return;
      if(!this.host || this.connection || conn.metadata?.game!=='cove-1'){
        conn.on('open',()=>{conn.send({type:'busy'});setTimeout(()=>conn.close(),300);});return;
      }attach(conn);
    });
    peer.on('error',e=>{if(current()&&!this.active)fail(messages[e.type]||'The room service could not connect. Try again in a moment.');});
    peer.on('disconnected',()=>{if(current()&&!this.active)fail('The room service disconnected. Create or join the room again.');});
  }
  send(data){if(this.connection?.open)this.connection.send(data);}
}
