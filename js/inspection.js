// Keep the inspection gestures separate from the timing-sensitive swing samples.
export function installInspection(canvas,world,enabled){
  const pointers=new Map();
  function pair(){
    const [a,b]=pointers.values();
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.hypot(a.x-b.x,a.y-b.y)};
  }
  function release(id){
    pointers.delete(id);
    if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!enabled()||e.button!==0&&e.button!==2||pointers.size>=2)return;
    e.preventDefault();e.stopImmediatePropagation();
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,pan:e.button===2||e.shiftKey});
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    const p=pointers.get(e.pointerId);if(!p)return;
    e.stopImmediatePropagation();
    const before=pointers.size===2?pair():null,dx=e.clientX-p.x,dy=e.clientY-p.y;
    p.x=e.clientX;p.y=e.clientY;
    if(before){
      const after=pair();
      if(before.distance>3&&after.distance>3)world.zoomInspection(before.distance/after.distance);
      world.dragInspection(after.x-before.x,after.y-before.y,true);
    }else world.dragInspection(dx,dy,p.pan||e.shiftKey);
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture']){
    canvas.addEventListener(event,e=>{
      if(!pointers.has(e.pointerId))return;
      e.stopImmediatePropagation();release(e.pointerId);
    });
  }
  canvas.addEventListener('wheel',e=>{
    if(!enabled())return;
    e.preventDefault();e.stopImmediatePropagation();
    const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1);
    world.zoomInspection(Math.exp(Math.max(-1,Math.min(1,pixels*.0015))));
  },{passive:false});
  canvas.addEventListener('contextmenu',e=>{if(enabled())e.preventDefault();});
  canvas.addEventListener('dblclick',()=>{if(enabled())world.resetInspection();});
  return ()=>{for(const id of pointers.keys())release(id);};
}
