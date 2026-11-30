import {safeReturnPath} from './auth-form.mjs';

export const loginPromptEvent='campus-login-prompt';
export function loginPromptTarget(path,fallback='/pages/home/index'){
 const [pathname,query='']=String(path||'').replace(/^#/, '').split(/[?](.*)/s);
 if(pathname!=='/pages/auth/index')return null;
 return safeReturnPath(new URLSearchParams(query).get('redirect')||fallback);
}
export function requestLoginPrompt(path){
 if(typeof window==='undefined'||typeof document==='undefined'||!document.documentElement.classList.contains('campus-web')||loginPromptTarget(path)===null)return false;
 const event=new CustomEvent(loginPromptEvent,{detail:{path},cancelable:true});
 return !window.dispatchEvent(event);
}
