// elapsed 使用毫秒；保留每帧小数位移，不依赖帧率或 DOM 滚动取整。
export function advanceShowcase(position,elapsed,cycle,speed=64){
 if(cycle<=0)return position;
 const next=(position+speed*Math.max(0,Math.min(64,elapsed))/1000)%cycle;
 return next===0?0:next<0?next+cycle:next;
}
