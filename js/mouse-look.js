// Mouse lock supplies unbounded deltas. Browsers that deny it still support
// orbiting over the green and putting with an ordinary press and drag.
export function installMouseLook(canvas, {enabled, look, zoom, begin, move, end, hint}) {
  let held = false, pending = false, fallback = !canvas.requestPointerLock, retryAfter = 0;
  let lastMouse = null, touch = null, pinch = null, touchTimer;
  const locked = () => document.pointerLockElement === canvas;
  function cancel() {
    held = false;lastMouse = null;
    clearTimeout(touchTimer);
    const ids = [touch?.id,pinch?.id];touch = pinch = null;
    for (const id of ids) if (id != null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    end();
  }
  function capture() {
    if (!enabled() || locked() || pending || !canvas.requestPointerLock || performance.now()<retryAfter ||
        !matchMedia('(any-pointer: fine)').matches) return;
    pending = true;
    try { canvas.requestPointerLock()?.catch(denied); } catch { denied(); }
  }
  function denied() {
    pending = false;
    if (enabled()) {fallback = true;retryAfter = performance.now()+1400;}
    hint(locked(), fallback);
  }
  function release() {
    cancel();
    if (locked()) document.exitPointerLock();
  }
  document.addEventListener('pointerlockchange', () => {
    pending = false;lastMouse = null;
    if (!locked()) cancel();
    else if (!enabled()) document.exitPointerLock();
    else fallback = false;
    hint(locked(), fallback);
  });
  document.addEventListener('pointerlockerror', denied);
  canvas.addEventListener('mousedown', e => {
    if (!enabled() || e.button !== 0 || e.sourceCapabilities?.firesTouchEvents) return;
    e.preventDefault();capture();
    held = true;lastMouse = [e.clientX, e.clientY];begin(e.timeStamp);
  });
  window.addEventListener('mousemove', e => {
    if (!enabled() || touch || e.sourceCapabilities?.firesTouchEvents) return;
    const captured = locked();
    if (!captured && !held && (!fallback || e.target !== canvas)) return;
    const dx = !captured && lastMouse && held ? e.clientX-lastMouse[0] : e.movementX;
    const dy = !captured && lastMouse && held ? e.clientY-lastMouse[1] : e.movementY;
    lastMouse = [e.clientX,e.clientY];
    if (held) move(dx,dy,e.timeStamp);
    else look(dx,dy);
  });
  window.addEventListener('mouseup', e => {
    if (e.button === 0 && held) {held = false;lastMouse = null;end();}
  });
  canvas.addEventListener('wheel', e => {
    if (!enabled()) return;
    e.preventDefault();
    if (!held && !touch?.putting) {
      const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1);
      zoom(Math.exp(Math.max(-1, Math.min(1, px * .0015))));
    }
  }, {passive: false});
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || !enabled()) return;
    if (touch && !pinch && !e.isPrimary) {
      e.preventDefault();clearTimeout(touchTimer);end();touch.putting=false;
      pinch={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);
      return;
    }
    if (!e.isPrimary || touch) return;
    e.preventDefault();canvas.setPointerCapture(e.pointerId);
    touch = {id:e.pointerId, x:e.clientX, y:e.clientY, distance:0, putting:false};
    touchTimer = setTimeout(() => {
      if (touch && enabled()) {touch.putting = true;begin(performance.now());}
    }, 260);
  });
  canvas.addEventListener('pointermove', e => {
    if (!touch || !enabled()) return;
    if (pinch) {
      const pointer = e.pointerId===touch.id ? touch : e.pointerId===pinch.id ? pinch : null;
      if (!pointer) return;
      const before=Math.hypot(pinch.x-touch.x,pinch.y-touch.y);
      pointer.x=e.clientX;pointer.y=e.clientY;
      const after=Math.hypot(pinch.x-touch.x,pinch.y-touch.y);
      if (before>4 && after>4) zoom(before/after);
      return;
    }
    if (touch.id !== e.pointerId) return;
    const dx = e.clientX-touch.x, dy = e.clientY-touch.y;
    touch.x = e.clientX;touch.y = e.clientY;
    if (touch.putting) move(dx,dy,e.timeStamp);
    else {
      touch.distance += Math.hypot(dx,dy);
      if (touch.distance > 4) {clearTimeout(touchTimer);look(dx,dy);}
    }
  });
  for (const event of ['pointerup','pointercancel','lostpointercapture']) {
    canvas.addEventListener(event, e => {if (touch?.id === e.pointerId || pinch?.id === e.pointerId) cancel();});
  }
  window.addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', () => {if (document.hidden) cancel();});
  return {capture, release, cancel, locked, get fallback() {return fallback;}};
}
