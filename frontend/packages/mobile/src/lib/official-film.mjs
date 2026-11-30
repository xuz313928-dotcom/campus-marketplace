export function youtubeFilm(value){
 try{
  const u=new URL(String(value||''));if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
  let id='';if(u.hostname==='youtu.be')id=u.pathname.slice(1);else if(['www.youtube.com','youtube.com','www.youtube-nocookie.com','youtube-nocookie.com'].includes(u.hostname))id=u.pathname==='/watch'?u.searchParams.get('v'):u.pathname.match(/^\/(?:embed|shorts)\/([^/]+)$/)?.[1];
  return /^[A-Za-z0-9_-]{11}$/.test(id||'')?{id,watch:'https://www.youtube.com/watch?v='+id,embed:'https://www.youtube.com/embed/'+id}:null;
 }catch{return null;}
}
export function youtubeEmbed(value,{autoplay=false,origin=''}={}){
 const film=youtubeFilm(value);if(!film)return '';
 const u=new URL(film.embed);for(const [key,val]of Object.entries({autoplay:autoplay?'1':'0',mute:'1',playsinline:'1',controls:'1',rel:'0',enablejsapi:'1'}))u.searchParams.set(key,val);
 try{const source=new URL(origin);if(['https:','http:'].includes(source.protocol))u.searchParams.set('origin',source.origin);}catch{}
 return u.href;
}
let sdk;
export function youtubeApi(){
 if(window.YT?.Player)return Promise.resolve(window.YT);
 if(sdk)return sdk;
 sdk=new Promise((resolve,reject)=>{
  const previous=window.onYouTubeIframeAPIReady;let timer,tag=document.createElement('script');
  const finish=()=>{clearTimeout(timer);tag.onerror=null;if(window.YT?.Player)resolve(window.YT);else reject(new Error('官方播放器尚未就绪'));};
  window.onYouTubeIframeAPIReady=()=>{try{previous?.();}finally{finish();}};
  tag.src='https://www.youtube.com/iframe_api';tag.async=true;tag.onerror=()=>{clearTimeout(timer);tag.remove();reject(new Error('官方播放器加载失败'));};
  timer=setTimeout(()=>{tag.remove();reject(new Error('官方播放器连接超时'));},12000);document.head.appendChild(tag);
 }).catch(error=>{sdk=null;throw error;});
 return sdk;
}
