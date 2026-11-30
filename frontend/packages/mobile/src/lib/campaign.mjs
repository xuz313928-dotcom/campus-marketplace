export function campaignTarget(value,pages){
 if(value==='/')return '/pages/home/index';
 if(typeof value!=='string'||!/^\/pages\/[A-Za-z0-9/_-]+(?:\?[^\s#]*)?$/.test(value))return '';
 const path=value.split('?')[0];return pages.some(page=>'/'+page.path===path)?value:'';
}
export function campaignIndex(index,length,step){return length>0?(index+step+length)%length:0;}

// Only the project's built-in vector posters use the desktop editorial scene.
// Uploaded campaign images and videos keep their actual configured media.
export function isBuiltInCampaign(slide){
 if(slide?.desktopEditorial!=null)return slide.desktopEditorial===true&&!slide.videoUrl;
 return !slide?.videoUrl&&slide?.textTone==='NONE'&&/^\/(?:api\/)?site\/assets\/(?:market-launch|campus-stories)\.svg(?:\?[^#]*)?$/.test(String(slide?.imageUrl||''));
}

export function campaignsAt(banners,placement='HOME'){
 if(!['HOME','AUTH','MESSAGES','COMMUNITY'].includes(placement)||!Array.isArray(banners))return [];
 return banners.filter(item=>item&&(item.placement||'HOME')===placement).slice().sort((a,b)=>(a.sortOrder||0)-(b.sortOrder||0)||(a.id||0)-(b.id||0));
}
export function campaignArtwork(slide){
 return slide?.desktopImageUrl||(isBuiltInCampaign(slide)&&slide?.desktopEditorial==null?'/api/site/assets/campus-campaign.png':slide?.imageUrl)||'';
}
