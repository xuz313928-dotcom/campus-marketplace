// A popstate entry already carries Vue Router's exact pre-navigation offset.
// The H5 shell uses manual restoration, and a list can mount after the route.
export function restoreList(env,top){
 const events=['wheel','pointerdown','touchstart','keydown'];
 let frame,attempts=0;
 function cancel(){
  env.cancelAnimationFrame(frame);
  for(const event of events)env.removeEventListener(event,cancel);
 }
 function align(){
  const max=Math.max(0,env.document.documentElement.scrollHeight-env.innerHeight);
  if(max>=top||++attempts>=120){
   env.scrollTo({left:0,top:Math.min(max,top),behavior:'instant'});
   cancel();
  }else frame=env.requestAnimationFrame(align);
 }
 for(const event of events)env.addEventListener(event,cancel,{passive:true});
 frame=env.requestAnimationFrame(()=>{frame=env.requestAnimationFrame(align)});
 return cancel;
}
