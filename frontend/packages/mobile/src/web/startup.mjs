export const startupReplayEvent='campus-web-startup-replay';
export const startupStateEvent='campus-web-startup-state';

// The shell mounts once per document: refresh replays, in-app navigation does not.
export function claimWebStartup(path,reduced=false){
 return !reduced && path==='/pages/home/index';
}

// The preview stays still until Play, including with reduced motion enabled.
export function initialStartup(path,reduced,search){
 if(claimWebStartup(path)&&new URLSearchParams(search).get('intro')==='1')return 'preview';
 return claimWebStartup(path,reduced)?'auto':null;
}

// Measure the real cover once. Returning to the identity transform matches the page
// even when the window is taller or wider than the artwork.
export function openingFrame({left,top,width,height},viewportWidth,viewportHeight){
 if(!width||!height||top<0||top>=viewportHeight)return null;
 return {
  scale:Math.max(1,viewportWidth/width,viewportHeight/height),
  x:(viewportWidth-width)/2-left,
  y:(viewportHeight-height)/2-top,
 };
}
