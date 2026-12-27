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
   if(Math.abs(time-audio.currentTime)<=.09)return
   // A streaming response may expose a zero-length seek range. Setting
   // currentTime then fires playing again at zero, causing a seek loop.
   const ranges=audio.seekable
   if(ranges&&(!ranges.length||time<ranges.start(0)||time>ranges.end(0)))return
   audio.onplaying=null
   audio.currentTime=time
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
