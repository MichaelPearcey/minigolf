import test from 'node:test';
import assert from 'node:assert/strict';
import {Room} from '../js/network.js';

test('a stalled or abandoned join releases only the guest seat', t => {
  t.mock.timers.enable({apis:['setTimeout']});
  const BrowserSocket = globalThis.WebSocket;
  let ws;
  class TestSocket {
    static OPEN = 1;
    readyState = 1;
    sent = [];
    constructor() { ws = this; }
    send(frame) { this.sent.push(frame); }
    close() { this.readyState = 3; }
    receive(data) { this.onmessage({data:JSON.stringify(data)}); }
  }
  globalThis.WebSocket = TestSocket;
  const started = [], codes = [], packets = [];
  const room = new Room({
    waiting:code => codes.push(code), connected:role => started.push(role),
    message:data => packets.push(data), progress() {}, error:assert.fail
  });
  t.after(() => { room.close(); globalThis.WebSocket = BrowserSocket; });
  room.open();
  ws.receive({type:'join',self:true,uid:'host',alias:'host',users:[]});
  const original = room.code;
  const knock = uid => ws.receive({uid,alias:'guest',message:{op:'knock',ticket:crypto.randomUUID()}});
  const ready = uid => ws.receive({uid,alias:'guest',message:{op:'ready'}});

  knock('stalled');
  t.mock.timers.tick(10001);
  ready('stalled');
  assert.deepEqual(started,[]);
  assert.equal(ws.readyState,TestSocket.OPEN);
  assert.deepEqual(codes,[original]);

  knock('cancelled');
  ws.receive({uid:'cancelled',message:{op:'bye'}});
  knock('friend');
  knock('third');
  assert.match(ws.sent.at(-1),/third.*"full"/);
  ready('third');
  ready('friend');
  assert.deepEqual(started,[0]);
  assert.equal(room.code,original);

  ws.receive({uid:'stalled',type:'leave'});
  ws.receive({uid:'third',message:{op:'game',data:{type:'shot'}}});
  assert.deepEqual(packets,[]);
  assert.equal(room.active,true);
  ws.receive({uid:'friend',message:{op:'game',data:{type:'shot'}}});
  assert.deepEqual(packets,[{type:'shot'}]);
});

test('a returning guest can reclaim its seat before the old leave arrives',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const sends=[],resumes=[];let syncs=0;
  const room=new Room({connected:(role,resuming)=>resumes.push(resuming),resync:()=>syncs++,progress(){},paused(){}});
  room.host=room.registered=true;room.started=room.active=true;room.partner='previous';room.ticket=crypto.randomUUID();
  room.transmit=(packet,uid)=>sends.push([packet.op,uid]);
  room.offerSeat('outsider',crypto.randomUUID());assert.deepEqual(sends.pop(),['full','outsider']);
  const ticket=room.ticket;
  room.offerSeat('replacement',ticket);assert.deepEqual(sends.pop(),['offer','replacement']);
  room.receive({uid:'replacement',message:{op:'ready'}});assert.deepEqual(resumes,[true]);
  room.receive({type:'leave',uid:'previous'});assert.equal(room.active,true);
  room.receive({type:'error',message:'User previous not found.'});assert.equal(room.active,true);
  room.offerSeat('replacement',ticket);assert.deepEqual(sends.pop(),['start','replacement']);
  assert.equal(syncs,1);assert.deepEqual(resumes,[true]);
  room.receive({type:'error',message:'User replacement not found.'});
  assert(room.started);assert(!room.active);assert.equal(room.ticket,ticket);room.close();
});

test('lost offers and starts are retried until the guest is seated',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const sends=[];const room=new Room({connected(){},progress(){}});
  room.ticket=crypto.randomUUID();room.transmit=packet=>sends.push(packet.op);
  room.requestSeat('host');t.mock.timers.tick(1800);
  assert.deepEqual(sends,['knock','knock']);
  room.receive({uid:'host',message:{op:'offer'}});assert.equal(sends.at(-1),'ready');
  t.mock.timers.tick(1800);assert.equal(sends.at(-1),'knock');
  room.receive({uid:'host',message:{op:'start'}});const count=sends.length;
  t.mock.timers.tick(1800);assert.equal(sends.length,count);room.close();
});
