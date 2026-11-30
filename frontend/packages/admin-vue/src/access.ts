import { ref, watch } from 'vue'
import { api, sessionVersion } from './api'
export const authorities=ref<string[]>([])
export const can=(permission?:string)=>!permission||authorities.value.includes(permission)
export async function refreshAccess(){const version=sessionVersion.value;const result=await api<string[]>('/admin/catalog/access');if(version===sessionVersion.value)authorities.value=result}
watch(sessionVersion,()=>{authorities.value=[]},{flush:'sync'})
