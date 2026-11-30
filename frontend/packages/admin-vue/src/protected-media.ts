import { watch } from 'vue'
import { session, safeUrl } from './api'
import { isProtectedUpload, createMediaCache } from './protected-media-policy.mjs'
const cache=createMediaCache((url:string)=>{if(url.startsWith('blob:'))URL.revokeObjectURL(url)})
watch(()=>[session.value?.accessToken,session.value?.userInfo?.id],()=>cache.clear(),{flush:'sync'})
export function acquireImage(value:string){
  const url=safeUrl(value)
  if(!isProtectedUpload(url,'/api',location.origin))return{promise:Promise.resolve(url),release(){}}
  const token=session.value?.accessToken
  return cache.acquire(url,async()=>{
    if(!token)throw new Error('请登录后查看交易凭证')
    const response=await fetch(url,{headers:{Authorization:'Bearer '+token},credentials:'omit',redirect:'error',cache:'no-store'})
    if(!response.ok)throw new Error(response.status===401?'登录已过期，请重新登录后查看图片':'图片读取失败，请重试')
    const blob=await response.blob()
    if(!blob.type.startsWith('image/'))throw new Error('该材料不是可预览的图片')
    return URL.createObjectURL(blob)
  })
}
