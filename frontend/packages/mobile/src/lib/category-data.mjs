import {request} from './api';
let tree,pending,loadedAt=0;
export async function loadCategoryTree(force=false){
 if(pending)return pending;
 if(!force&&tree&&Date.now()-loadedAt<30000)return tree;
 pending=request('/categories/tree').then(rows=>{
  if(!Array.isArray(rows))throw new Error('分类加载失败，请重试');
  tree=rows;loadedAt=Date.now();return tree;
 }).finally(()=>{pending=null;});
 return pending;
}
