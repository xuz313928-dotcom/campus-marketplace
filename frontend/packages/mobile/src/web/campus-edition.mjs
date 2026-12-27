import {categoryArtwork} from '../lib/category-artwork.mjs'

// Identify only the original stock artwork, never a banner by title or position.
// Match both halves of the seeded message banner so a new crop in the editor always wins.
const stockPhotos={
 SHOWCASE:{
  'abe00c20-2811-4c74-841d-9b54cfdbe574.webp':'sound',
  '5f1cdf42-4369-4528-b15a-e9dcc7c38d33.jpg':'wardrobe',
  '32edd6c5-e957-45c9-a986-ef61cfd6bbdf.webp':'library'
 },
 FEATURE:{'e07ac050-9823-4d56-ad1f-d063b22353ae.webp':'reading','d2be7b9c-71e8-4cb9-b80c-72d5a367bfe4.webp':'bicycle'},
 COMMUNITY:{'a9a26dd4-f855-42b6-a8cc-6dad5b5cc7f7.jpg':'bookstall'},
 AUTH:{'a9a26dd4-f855-42b6-a8cc-6dad5b5cc7f7.jpg':'library'}
}
export function desktopCampaign(row,photos){
 if(row?.placement==='MESSAGES'&&photos.conversation&&!row.videoUrl
   &&row.imageUrl==='/api/uploads/49211518-4707-47e8-9e22-fb81d016609d.webp'
   &&row.desktopImageUrl==='/api/uploads/d96c812f-7e53-49c8-94ac-0d5c3478f94b.webp'){
  return {...row,imageUrl:photos.conversation,desktopImageUrl:photos.conversation}
 }
 if(!row||row.desktopImageUrl)return row
 if((row.placement||'HOME')==='HOME'&&photos.film&&photos.poster
   &&/^\/(?:api\/)?uploads\/f8f9d9a2-b884-41ba-ad91-95f02be1b9d6\.mp4$/.test(row.videoUrl)
   &&/^\/(?:api\/)?uploads\/1a008430-320c-45f6-8b54-03938149cdfc\.jpg$/.test(row.imageUrl)){
  return {...row,videoUrl:photos.film,desktopImageUrl:photos.poster,bookFilm:true}
 }
 if(row.videoUrl)return row
 const file=row.imageUrl?.match(/^\/(?:api\/)?uploads\/([a-f0-9-]+\.(?:webp|jpg))$/)?.[1]
 const photo=photos[stockPhotos[row.placement]?.[file]]
 if(!photo)return row
 return {...row,desktopImageUrl:photo,textTone:row.textTone==='DARK'?'LIGHT':row.textTone}
}

export function collectionKey(category){
 if(!category)return ''
 const fallback=categoryArtwork(category.name)
 if(!fallback||categoryArtwork(category.name,category.iconUrl)!==fallback)return ''
 return fallback.split('/').pop().replace('.png','')
}

// Only this display sample reused the fashion banner as its sole product image.
export function isDisplayOutfit(goods){
 return goods?.id===230&&goods.revision===6&&goods.seller?.id===6
  &&goods.title==='黑色针织无袖上衣'&&goods.description==='商品陈列示例，仅用于页面展示。'
  &&goods.coverImage==='/api/uploads/5f1cdf42-4369-4528-b15a-e9dcc7c38d33.jpg'
  &&goods.images?.length===1&&goods.images[0]===goods.coverImage
}

// These two editorial posts used the old fashion campaign and the coffee-video still.
// Limit the override to the published revision. The original upload remains available.
const editorials={
 232:['校园日常｜书桌上的一点灵感','/api/uploads/4adca57f-594e-4582-b2fa-247c5061a0d3.jpg','reading'],
 234:['穿搭灵感｜让旧衣有新搭配','/api/uploads/506caab9-2c26-42f5-b50a-85d3586844d8.jpg','outfit']
}
export function stockPostCover(post,photos){
 if(post?.authorId!==6||post.revision!==2||post.videoUrl||post.images?.length!==1)return ''
 const entry=editorials[post.id]
 return entry&&post.title===entry[0]&&post.images[0]===entry[1]?photos[entry[2]]||'':''
}
