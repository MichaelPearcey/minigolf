// Itty Sockets delivers ordered WebSocket messages and assigns each socket a uid.
// Only the join handshake is about membership. Game packets go to one player.
const RELAY = 'wss://itty.ws/c/palm-putt-cove-v6-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RESERVE_MS = 10000;
export const validCode = code => /^[A-HJ-NP-Z2-9]{8}$/.test(code);

function makeCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), n => ALPHABET[n % 32]).join('');
}

function guestTicket(code) {
  const fresh = crypto.randomUUID();
  try {
    const key = 'palm-putt-seat-' + code;
    const ticket = sessionStorage.getItem(key) || fresh;
    sessionStorage.setItem(key, ticket);
    return ticket;
  } catch { return fresh; }
}

export class Room {
  constructor(events) {
    this.events = events;
    this.socket = null;
  }

  open(joinCode = '') {
    this.close();
    this.host = !joinCode;
    this.code = joinCode || makeCode();
    this.ticket = this.host ? null : guestTicket(this.code);
    this.registered = false;
    this.started = false;
    this.retryDelay = 800;
    this.connect();
  }

  connect() {
    const role = this.host ? 'host' : 'guest';
    let ws;
    try {
      ws = new WebSocket(RELAY + this.code + '?as=' + role + '&announce=true&list=true');
    } catch {
      this.fail('The browser could not open the secure room connection. Allow WebSockets and try again.');
      return;
    }
    this.socket = ws;
    this.connectTimer = setTimeout(() => {
      if (this.socket === ws) this.lostSocket(ws);
    }, 12000);
    ws.onmessage = event => {
      if (this.socket !== ws || typeof event.data !== 'string') return;
      let envelope;
      try { envelope = JSON.parse(event.data); } catch { return; }
      if (envelope && typeof envelope === 'object') this.receive(envelope);
    };
    ws.onclose = () => { if (this.socket === ws) this.lostSocket(ws); };
    // Browsers follow a failed WebSocket handshake with a close event.
    ws.onerror = () => {};
  }

  receive(event) {
    if (event.type === 'error') {
      // A snapshot can be in flight when its recipient disconnects. The
      // relay reports that individual send after announcing the leave.
      const departed=/^User (\S+) not found\.$/i.exec(event.message||'');
      if (this.registered && departed) {
        const uid=departed[1];
        if (this.candidate?.uid===uid) this.releaseCandidate();
        if (this.partner===uid) this.lostPartner();
        return;
      }
      if (this.registered && this.host && !this.started) {
        this.releaseCandidate();
        return;
      }
      this.fail('The room relay declined this connection. Wait a moment and try again.');
      return;
    }
    if (event.type === 'join') {
      if (event.self) {
        clearTimeout(this.connectTimer);
        this.retryDelay = 800;
        const otherHost = event.users?.find(user => !user.self && user.alias === 'host');
        if (this.host && otherHost) {
          if (this.registered) this.lostSocket(this.socket);
          else this.fail('That room code is already in use. Create a new room.');
          return;
        }
        this.registered = true;
        if (this.host) {
          if (!this.started) this.events.waiting(this.code);
        } else {
          if (!this.started) this.joinTimer = setTimeout(() => this.fail(
            'The host did not answer. Check that both players have refreshed the game and that the room code is current.'
          ), 16000);
          if (otherHost) this.requestSeat(otherHost.uid);
          else {this.events.progress('Waiting for the host to open this room…');this.rediscoverHost();}
        }
      } else if (!this.host && !this.active && event.alias === 'host') {
        this.requestSeat(event.uid);
      }
      return;
    }
    if (event.type === 'leave') {
      if (this.candidate && event.uid === this.candidate.uid) this.releaseCandidate();
      if (this.partner && event.uid === this.partner) this.lostPartner();
      return;
    }
    if (event.type || !event.uid || !event.message || typeof event.message !== 'object') return;
    const {uid, message} = event;
    if (this.host && message.op === 'knock' && event.alias === 'guest') {
      this.offerSeat(uid, message.ticket);
      return;
    }
    if (this.host && message.op === 'ready' && uid === this.candidate?.uid) {
      this.ticket = this.candidate.ticket;
      this.releaseCandidate(false);
      this.partner = uid;
      this.transmit({op:'start'}, uid);
      this.begin();
      return;
    }
    if (this.host && message.op === 'bye' && uid === this.candidate?.uid) {
      this.releaseCandidate();
      return;
    }
    if (uid !== this.partner) return;
    if (!this.host && !this.active && message.op === 'offer') this.transmit({op:'ready'}, uid);
    if (!this.host && !this.active && message.op === 'start') this.begin();
    if (!this.host && message.op === 'full') this.fail('Both seats in this room are taken. Ask your friend for a new room.');
    if (message.op === 'bye') {
      this.fail(this.started ? 'Your friend left the round.' : 'The host closed the room. Ask for a new invite.');
    }
    if (this.active && message.op === 'game' && message.data && typeof message.data === 'object') {
      this.events.message(message.data);
    }
  }

  requestSeat(uid) {
    this.partner = uid;
    this.events.progress('Host found. Joining your seat…');
    clearTimeout(this.seatTimer);
    const knock = () => {
      if (this.active || this.partner !== uid) return;
      this.transmit({op:'knock', ticket:this.ticket}, uid);
      this.seatTimer = setTimeout(knock, 1800);
    };
    knock();
  }

  offerSeat(uid, ticket) {
    if (typeof ticket !== 'string' || !/^[a-f0-9-]{36}$/i.test(ticket)) return;
    if ((this.ticket && ticket !== this.ticket) || (this.candidate && this.candidate.ticket !== ticket)) {
      this.transmit({op:'full'}, uid);
      return;
    }
    if (this.active && uid === this.partner) {
      this.transmit({op:'start'}, uid);
      this.events.resync?.();
      return;
    }
    // The relay can announce the replacement socket before retiring its old
    // uid. Only the holder of this seat's original ticket may hand it over.
    if (this.active) this.lostPartner();
    if (this.candidate && this.candidate.uid !== uid) this.releaseCandidate(false);
    if (!this.candidate) {
      this.candidate = {uid, ticket};
      this.reserveTimer = setTimeout(() => this.releaseCandidate(), RESERVE_MS);
      this.events.progress('Friend found. Confirming their connection…');
    }
    this.transmit({op:'offer'}, uid);
  }

  releaseCandidate(announce = true) {
    clearTimeout(this.reserveTimer);
    this.candidate = null;
    if (announce && !this.started) this.events.progress('Your room is still open. Your friend can retry the same invite.');
  }

  begin() {
    clearTimeout(this.joinTimer);
    clearTimeout(this.seatTimer);
    const resuming = this.started;
    this.active = this.started = true;
    this.events.connected(this.host ? 0 : 1, resuming);
  }

  lostPartner() {
    clearTimeout(this.seatTimer);
    this.partner = null;
    this.active = false;
    if (this.started) this.events.paused('Waiting for your friend to reconnect. Keep this tab open to resume the round.');
    else this.events.progress('Waiting for the host to reconnect…');
    this.rediscoverHost();
  }

  rediscoverHost() {
    if (this.host || !this.started) return;
    clearTimeout(this.seatTimer);
    this.seatTimer=setTimeout(()=>{
      if (!this.active && !this.partner && this.socket) this.lostSocket(this.socket);
    },6000);
  }

  lostSocket(ws) {
    this.socket = null;
    ws.close();
    clearTimeout(this.connectTimer);
    clearTimeout(this.joinTimer);
    clearTimeout(this.seatTimer);
    this.releaseCandidate(false);
    this.partner = null;
    this.active = false;
    if (!(this.host && this.registered) && !this.started) {
      this.fail('Could not reach the room relay. Check your internet connection and allow secure WebSockets to itty.ws, then retry.');
      return;
    }
    const message = 'Reconnecting to the room relay. Your room code stays the same.';
    if (this.started) this.events.paused(message);
    else this.events.progress(message);
    this.retryTimer = setTimeout(() => this.connect(), this.retryDelay);
    this.retryDelay = Math.min(8000, this.retryDelay * 2);
  }

  transmit(packet, uid) {
    if (uid && this.socket?.readyState === WebSocket.OPEN) {
      // The relay's direct-message frame is US + recipient uid + US + JSON.
      this.socket.send('\u001f' + uid + '\u001f' + JSON.stringify(packet));
    }
  }

  send(data) {
    if (this.active) this.transmit({op:'game', data}, this.partner);
  }

  fail(message) {
    const retryCode = this.host ? '' : this.code;
    this.close();
    this.events.error(message, retryCode);
  }

  close() {
    this.transmit({op:'bye'}, this.partner || this.candidate?.uid);
    clearTimeout(this.connectTimer);
    clearTimeout(this.joinTimer);
    clearTimeout(this.seatTimer);
    clearTimeout(this.retryTimer);
    this.releaseCandidate(false);
    const ws = this.socket;
    this.socket = this.partner = null;
    this.active = this.started = false;
    ws?.close();
  }
}
