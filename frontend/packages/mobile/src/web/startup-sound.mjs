// Keep the animation as the clock. A slow MP3 must never delay the home page.
export function openingSound(audio,elapsed){
 let stopped=false
 function stop(){
  if(stopped)return
  stopped=true
  audio.onplaying=null
  audio.pause()
 }
 async function start(){
  if(stopped)return false
  audio.onplaying=()=>{
   const time=elapsed()/1000
   if(time>=Math.min(2.16,audio.duration||Infinity))return stop()
   if(Math.abs(time-audio.currentTime)>.09)audio.currentTime=time
  }
  try{
   await audio.play()
   return !stopped
  }catch{
   // A fresh browser can require a gesture. The hero exposes an explicit replay.
   stop()
   return false
  }
 }
 return {start,stop}
}
