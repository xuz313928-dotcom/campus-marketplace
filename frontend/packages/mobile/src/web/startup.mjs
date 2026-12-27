export const startupStateEvent='campus-web-startup-state';

export function claimWebStartup(path){
 return path==='/pages/home/index';
}

export function initialStartup(path,reduced,search=''){
 if(!claimWebStartup(path))return null;
 // The explicit full-opening link is also useful in reduced-motion webviews.
 return reduced&&new URLSearchParams(search).get('intro')!=='1'?'gentle':'auto';
}

// Measure the untransformed cover. Returning to the identity transform matches the page
// even when the window is taller or wider than the artwork.
export function openingFrame({left,top,width,height},viewportWidth,viewportHeight){
 if(!width||!height||!viewportWidth||!viewportHeight||top<0)return null;
 return {
  scale:Math.max(1,viewportWidth/width,viewportHeight/height),
  x:(viewportWidth-width)/2-left,
  y:(viewportHeight-height)/2-top,
 };
}
