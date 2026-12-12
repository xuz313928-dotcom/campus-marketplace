// Cloudflare sends ISO instants. Keep timezone-free campus wall times intact.
export function tradeTime(value){
  if(!value)return '待定';
  const raw=String(value);
  if(!/(?:Z|[+-]\d\d:\d\d)$/i.test(raw))return raw.replace('T',' ').slice(0,16);
  const millis=Date.parse(raw);
  if(!Number.isFinite(millis))return '待定';
  return new Date(millis+8*3600000).toISOString().slice(0,16).replace('T',' ');
}
