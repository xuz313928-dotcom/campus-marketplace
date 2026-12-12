export const cleanTitle=value=>String(value||'').replace(/【测试】|\[测试\]/g,'').trim();
export function filmLines(value){
 const title=cleanTitle(value)||'校园视频';
 const split=title.search(/[｜|]/);
 if(split<=0||split===title.length-1)return [title];
 return [title.slice(0,split).trim(),title.slice(split+1).trim()];
}
export function catalogPath(category){return category?.id!=null?'/pages/search/index?categoryId='+encodeURIComponent(category.id)+(category.name?'&categoryName='+encodeURIComponent(category.name):''):'/pages/search/index';}
export function pictureOf(item){return item?.coverImage||item?.images?.[0]||'';}
export function diverseGoods(items,count=6){const selected=[],seen=new Set();for(const item of items||[]){if(!pictureOf(item)||seen.has(item.categoryId))continue;seen.add(item.categoryId);selected.push(item);if(selected.length===count)return selected;}for(const item of items||[])if(pictureOf(item)&&!selected.some(x=>String(x.id)===String(item.id))){selected.push(item);if(selected.length===count)break;}return selected;}
export function leafCategories(rows){return(Array.isArray(rows)?rows:[]).flatMap(x=>x.children?.length?leafCategories(x.children):[x]);}
const timestamp=value=>Date.parse(/(?:Z|[+-]\d\d:\d\d)$/.test(value)?value:value+'+08:00');
export function activeCampaigns(rows,placement,time=Date.now()){return(Array.isArray(rows)?rows:[]).filter(x=>(x.placement||'HOME')===placement&&x.status!=='DISABLED'&&(!x.startTime||timestamp(x.startTime)<=time)&&(!x.endTime||timestamp(x.endTime)>time)).slice().sort((a,b)=>(a.sortOrder||0)-(b.sortOrder||0));}
