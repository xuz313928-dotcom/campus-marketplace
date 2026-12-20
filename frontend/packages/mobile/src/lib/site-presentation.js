import {webBanner} from '../web/edition-photos';
import { reactive } from 'vue';
import { request,media } from './api';
export const sitePresentation=reactive({branding:{siteName:'校园集市',logoUrl:'/static/branding/campus.svg',faviconUrl:'/static/branding/campus.svg'},banners:[],loaded:false,error:''});
let pending=null,lastRead=0;
export async function loadSitePresentation(force=false){
 if(pending)return pending;
 if(!force&&sitePresentation.loaded&&Date.now()-lastRead<30000)return sitePresentation;
 pending=(async()=>{try{const data=await request('/site/presentation');if(!data?.branding||!Array.isArray(data.banners))throw new Error('品牌配置响应异常');sitePresentation.branding=data.branding;sitePresentation.banners=typeof __CAMPUS_WEB__!=='undefined'&&__CAMPUS_WEB__?data.banners.map(webBanner):data.banners;sitePresentation.loaded=true;sitePresentation.error='';lastRead=Date.now();}catch(e){sitePresentation.error=e.message;}return sitePresentation;})().finally(()=>{pending=null;});return pending;
}
export function applySiteHead(title){
 // #ifdef H5
 if(typeof document!=='undefined'){
  const brand=sitePresentation.branding;document.title=title&&title!==brand.siteName?title+' · '+brand.siteName:brand.siteName;
  let icon=document.querySelector('link[rel="icon"]');if(!icon){icon=document.createElement('link');icon.rel='icon';document.head.appendChild(icon);}icon.removeAttribute?.('type');icon.href=media(brand.faviconUrl||'/static/branding/campus.svg');
 }
 // #endif
}
