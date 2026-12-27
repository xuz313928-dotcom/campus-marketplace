// Identify only the original stock artwork, never a banner by title or position.
// A new upload or an explicit desktop crop from the editor always wins.
const stockPhotos={
 SHOWCASE:{
  'abe00c20-2811-4c74-841d-9b54cfdbe574.webp':'sound',
  '5f1cdf42-4369-4528-b15a-e9dcc7c38d33.jpg':'wardrobe',
  '32edd6c5-e957-45c9-a986-ef61cfd6bbdf.webp':'library'
 },
 FEATURE:{'d2be7b9c-71e8-4cb9-b80c-72d5a367bfe4.webp':'bicycle'},
 COMMUNITY:{'a9a26dd4-f855-42b6-a8cc-6dad5b5cc7f7.jpg':'bookstall'},
 AUTH:{'a9a26dd4-f855-42b6-a8cc-6dad5b5cc7f7.jpg':'library'}
}
export function desktopCampaign(row,photos){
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
