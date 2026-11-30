import fs from 'node:fs/promises';
import {api,atomic,file} from './department-content.mjs';
const state=JSON.parse(await fs.readFile(file('department-content-private.json'),'utf8'));
if(process.argv.includes('--upload')){
 for(const[name,type,filename]of[['openingPoster','image/jpeg','opening-neon.jpg'],['openingVideo','video/mp4','opening-neon-sound.mp4'],['audioPoster','image/jpeg','opening-audio.jpg'],['stylePoster','image/jpeg','opening-style.jpg'],['bikePoster','image/jpeg','landing-bike.jpg'],['campusPoster','image/jpeg','landing-campus.jpg']]){
  if(state[name])continue;
  const bytes=await fs.readFile(file(filename)),data=new FormData();data.append('file',new File([bytes],filename,{type}));
  state[name]=(await api('/admin/presentation/upload','POST',data)).url;await atomic('department-content-private.json',state);console.log('Uploaded '+name+' ('+bytes.length+' bytes)');
 }
}
if(process.argv.includes('--publish')){
 for(const key of ['openingPoster','openingVideo','audioPoster','stylePoster','deskPoster','bikePoster','campusPoster'])if(!state[key])throw Error('缺少已上传的宣传素材：'+key);
 const site=await api('/admin/presentation'),home=site.banners.filter(x=>(x.placement||'HOME')==='HOME'),categories=await api('/categories/tree');
 function category(name){const row=categories.find(x=>x.name===name);if(!row)throw Error('真实分类不存在：'+name);return '/pages/search/index?categoryId='+row.id+'&categoryName='+encodeURIComponent(row.name);}
 const officialId=state.officialBannerId||home[0]?.id,fallbackId=state.fallbackBannerId||home.find(x=>x.id!==officialId)?.id;
 const first=placement=>site.banners.find(x=>x.placement===placement)?.id;
 const specifications=[
  ['officialBannerId',{id:officialId,placement:'HOME',title:'Selfridges 官方影片 · 参考展示',imageUrl:'https://i.ytimg.com/vi/Qy2WbushpeE/hqdefault.jpg',videoUrl:'https://www.youtube.com/watch?v=Qy2WbushpeE',textTone:'NONE',linkUrl:'',sortOrder:1,status:'DISABLED'}],
  ['fallbackBannerId',{id:fallbackId,placement:'HOME',title:'校园风格影像',imageUrl:state.openingPoster,videoUrl:state.openingVideo,textTone:'NONE',linkUrl:'',sortOrder:0}],
  ['showcaseAudioId',{id:state.showcaseAudioId,placement:'SHOWCASE',title:'好声音，随身听。',overline:'数码与影音',description:'耳机、音箱与随身数码',imageUrl:state.audioPoster,textTone:'DARK',linkUrl:category('数码电子'),buttonText:'探索数码',sortOrder:0}],
  ['showcaseStyleId',{id:state.showcaseStyleId,placement:'SHOWCASE',title:'穿出你的日常。',overline:'服饰与配件',description:'衣橱换新，从校园开始',imageUrl:state.stylePoster,textTone:'LIGHT',linkUrl:category('服饰鞋包'),buttonText:'逛逛衣橱',sortOrder:1}],
  ['showcaseDeskId',{id:state.showcaseDeskId,placement:'SHOWCASE',title:'给书桌，换个搭档。',overline:'学习与办公',description:'书本、文具与桌面好物',imageUrl:state.deskPoster,textTone:'LIGHT',linkUrl:category('文具办公'),buttonText:'看看桌面好物',sortOrder:2}],
  ['featureOneId',{id:state.featureOneId,placement:'FEATURE',title:'学习与数码',description:'从一张书桌开始',imageUrl:state.deskPoster,textTone:'DARK',linkUrl:category('数码电子'),sortOrder:0}],
  ['featureTwoId',{id:state.featureTwoId,placement:'FEATURE',title:'骑行与出行',description:'课后，骑远一点',imageUrl:state.bikePoster,textTone:'DARK',linkUrl:category('骑行出行'),sortOrder:1}],
  ['authPromoId',{id:state.authPromoId||first('AUTH'),placement:'AUTH',title:'好物，在校园相遇。',description:'闲置交易 · 校园动态',imageUrl:state.campusPoster,textTone:'DARK',linkUrl:'',sortOrder:0,motionEnabled:false}],
  ['communityPromoId',{id:state.communityPromoId||first('COMMUNITY'),placement:'COMMUNITY',title:'校园生活，\n正在发生。',overline:'校园动态',description:'同学的图文、视频、使用体验与求购。',imageUrl:state.campusPoster,textTone:'DARK',linkUrl:'/pages/community/index',buttonText:'看看同学的动态',sortOrder:0}],
  ['servicePromoId',{id:state.servicePromoId||first('MESSAGES'),placement:'MESSAGES',title:'交易里的问题，\n在这里聊清楚。',overline:'助手与客服',description:'了解商品、查看卖家信用，或联系人工客服。',imageUrl:state.audioPoster,textTone:'DARK',linkUrl:'/pages/assistant/index',buttonText:'咨询助手与客服',sortOrder:0}]
 ];
 for(const[key,row]of specifications){
  const payload={...site.banners.find(x=>x.id===row.id),description:'',overline:'',buttonText:'',videoUrl:'',textTone:'LIGHT',linkUrl:'',...row,status:row.status||'ENABLED',startTime:null,endTime:null,motionEnabled:row.motionEnabled!==false,desktopEditorial:false,desktopImageUrl:''};delete payload.id;
  state[key]=(await api('/admin/presentation/banners'+(row.id?'/'+row.id:''),row.id?'PUT':'POST',payload)).id;await atomic('department-content-private.json',state);
 }
 state.openingConfigured=true;state.directOpening=true;state.longStorefront=true;await atomic('department-content-private.json',state);console.log('Published opening, 3 independent carousel slides, 2 features, authentication, community and service campaigns. No inventory was created.');
}
