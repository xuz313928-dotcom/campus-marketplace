// URL text only. Never resolve DNS or request a submitted website.
export const URL_FEATURES=Object.freeze(['hostLength','hostLabels','hostDigitRatio','hostHyphens','hostEntropy','longestHostLabel','hostIsIp','hostPunycode','hostVowelRatio','pathLength','pathSegments','pathEntropy','queryLength','queryPairs','fragmentLength','encodedCharacters','hasUserInfo','pathDigitsRatio','sensitiveWords','hostHexRatio','pathDots','pathDoubleSlashes']);
function entropy(text){if(!text.length)return 0;const counts=new Map();for(const c of text)counts.set(c,(counts.get(c)||0)+1);return -[...counts.values()].reduce((n,c)=>n+(c/text.length)*Math.log2(c/text.length),0)}
const ratio=(s,re)=>(s.match(re)||[]).length/Math.max(1,s.length);
export function urlFeatures(input){
 if(typeof input!=='string'||input.length>2048)return null;
 let u;try{u=new URL(input)}catch{return null}
 if(!['http:','https:'].includes(u.protocol)||!u.hostname||u.port&&u.port!=='80'&&u.port!=='443')return null;
 const host=u.hostname.toLowerCase().replace(/^www\./,''),path=u.pathname,query=u.search.slice(1),fragment=u.hash.slice(1),body=path+'?'+query;
 const values=[host.length,host.split('.').length,ratio(host,/\d/g),(host.match(/-/g)||[]).length,entropy(host),Math.max(...host.split('.').map(x=>x.length)),/^\d+\.\d+\.\d+\.\d+$/.test(host)||host.startsWith('[')?1:0,host.includes('xn--')?1:0,ratio(host,/[aeiou]/g),path.length,path.split('/').filter(Boolean).length,entropy(path),query.length,query?query.split('&').length:0,fragment.length,(body.match(/%[a-f0-9]{2}/gi)||[]).length,u.username||u.password?1:0,ratio(path,/\d/g),(body.toLowerCase().match(/login|verify|signin|account|secure|wallet|payment|update|password|billing/g)||[]).length,ratio(host,/[a-f0-9]/g),(path.match(/\./g)||[]).length,(path.match(/\/\//g)||[]).length];
 return{host:u.hostname.toLowerCase(),canonical:u.href,values:values.map(Math.fround)};
}
export function urlsInText(text){const found=String(text||'').match(/(?:https?:\/\/|www\.)[^\s<>"'，。；、！？（）【】]+/gi)||[];return [...new Set(found.map(s=>s.replace(/[).,;!?]+$/,'')).map(s=>/^www\./i.test(s)?'https://'+s:s))].slice(0,5)}
