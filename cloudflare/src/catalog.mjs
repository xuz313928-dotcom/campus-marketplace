import{canUseSandbox,meetupOnly}from'./evidence-origin.mjs';
import{readBatch,recordPage,all,one,run,stmt,get,list,row,create,update,softDelete,setting,saveSetting,parse,pick,text,id,fail,requireUser,requireAdmin,isAdmin,audit,now,DAY}from'./db.mjs';
import{userInfo}from'./auth.mjs';
export const defaultBrand={siteName:'校园集市',logoUrl:'/static/branding/campus.svg',faviconUrl:'/static/branding/campus.svg',version:0};
export const safeMedia=value=>typeof value==='string'&&(/^(?:\/static\/|\/(?:api\/)?uploads\/)/.test(value)||/^https:\/\//.test(value));
export async function categories(ctx,admin=false){let records=await all(ctx.db,"SELECT * FROM records WHERE kind='category' AND deleted_at IS NULL ORDER BY json_extract(body,'$.sortOrder'),id");let values=records.map(r=>({...row(r),name:r.title,enabled:parse(r.body).enabled!==false,parentId:parse(r.body).parentId||null,children:[]}));if(!admin){const disabled=new Set(values.filter(r=>!r.enabled).map(r=>r.id));for(let i=0;i<values.length;i++)for(const r of values)if(disabled.has(r.parentId))disabled.add(r.id);values=values.filter(r=>!disabled.has(r.id));}const map=new Map(values.map(r=>[r.id,r]));for(const r of values)if(map.has(r.parentId))map.get(r.parentId).children.push(r);return values.filter(r=>!map.has(r.parentId));}
export const visibleSeller=ctx=>meetupOnly(ctx)
 ?"owner_id IN (SELECT id FROM users WHERE status='ACTIVE' AND json_extract(profile,'$.qaCohort') IS NULL)"
 :"owner_id IN (SELECT id FROM users WHERE status='ACTIVE')";
export async function goodsDTOs(ctx,records){
 if(!records.length)return []
 const bodies=records.map(record=>parse(record.body))
 const goodsIds=JSON.stringify(records.map(r=>r.id))
 const owners=JSON.stringify([...new Set(records.map(r=>r.owner_id))])
 const metadataIds=JSON.stringify([...new Set(bodies.flatMap(b=>[b.categoryId,...(b.tagIds||[])]).filter(id=>id!=null))])
 // One parameter per ID set, including pages of 100 goods with multiple tags.
 const {db}=ctx
 const [users,metadata,relations,stats]=await readBatch(db,[
  stmt(db,'SELECT id,username,roles,profile,status FROM users WHERE id IN (SELECT value FROM json_each(?))',[owners]),
  stmt(db,"SELECT * FROM records WHERE kind IN ('category','tag') AND deleted_at IS NULL AND id IN (SELECT value FROM json_each(?))",[metadataIds]),
  stmt(db,"SELECT target_id,COUNT(*) n,MAX(CASE WHEN user_id=? THEN 1 ELSE 0 END) own FROM relations WHERE kind='favorite' AND target_id IN (SELECT value FROM json_each(?)) GROUP BY target_id",[ctx.user?.id||0,goodsIds]),
  stmt(db,'SELECT * FROM record_stats WHERE record_id IN (SELECT value FROM json_each(?))',[goodsIds])
 ])
 const um=new Map(users.map(r=>[r.id,r])),meta=new Map(metadata.map(r=>[r.id,r])),rm=new Map(relations.map(r=>[r.target_id,r])),sm=new Map(stats.map(r=>[r.record_id,r]));
 return records.map((record,i)=>{const b=bodies[i],seller=userInfo(um.get(record.owner_id));return{...row(record),...pick(b,['description','price','condition','deliveryMethod','goodsType','virtualDeliveryMode','images','categoryId','originalPrice']),onlinePurchaseAvailable:canUseSandbox(ctx,parse(um.get(record.owner_id)?.profile).qaCohort),sellerId:record.owner_id,sellerUsername:seller?.username||'已注销用户',sellerAvatar:seller?.avatar||null,seller:seller?{...seller,email:null,phone:null}:null,categoryName:meta.get(b.categoryId)?.title||'',tags:(b.tagIds||[]).map(key=>meta.get(key)).filter(Boolean).map(r=>({...row(r),name:r.title})),coverImage:b.images?.[0]||'',viewCount:sm.get(record.id)?.views||0,favoriteCount:rm.get(record.id)?.n||0,isFavorited:!!rm.get(record.id)?.own,stock:record.state==='APPROVED'?1:0,soldCount:record.state==='SOLD'?1:0};});}
export async function goodsDTO(ctx,record){return(await goodsDTOs(ctx,[record]))[0];}
async function goodsList(ctx,own=false,admin=false){const q=ctx.params,conditions=[],values=[];if(own){conditions.push('owner_id=?');values.push(requireUser(ctx).id);}else if(!admin){conditions.push("state='APPROVED'",visibleSeller(ctx));}if((own||admin)&&q.get('status')){conditions.push('state=?');values.push(q.get('status'));}if(q.get('categoryId')){const tree=await categories(ctx,admin);const matching=[];function find(nodes,take=false){for(const n of nodes){const chosen=take||String(n.id)===q.get('categoryId');if(chosen)matching.push(n.id);find(n.children,chosen);}}find(tree);if(!matching.length)return{content:[],totalElements:0,totalPages:0,number:0,size:20,last:true,first:true};conditions.push("CAST(json_extract(body,'$.categoryId') AS INTEGER) IN (SELECT value FROM json_each(?))");values.push(JSON.stringify(matching));}
 const keyword=(q.get('keyword')||'').normalize('NFKC').trim().slice(0,100);
 for(const[key,op]of[['minPrice','>='],['maxPrice','<=']])if(q.has(key)&&q.get(key)!==''){const price=Number(q.get(key));if(!Number.isFinite(price)||price<0)fail(400,'价格筛选格式不正确');conditions.push("CAST(json_extract(body,'$.price') AS REAL)"+op+'?');values.push(price);}
 const tags=q.getAll('tags').flatMap(v=>v.split(',')).filter(Boolean).slice(0,20);for(const tag of tags){conditions.push("EXISTS(SELECT 1 FROM json_each(json_extract(records.body,'$.tagIds')) WHERE CAST(value AS INTEGER)=?)");values.push(id(tag));}
 const p=Math.max(0,parseInt(q.get('page')||'0')||0),size=Math.max(1,Math.min(100,parseInt(q.get('size')||'20')||20))
 const where="kind='goods' AND deleted_at IS NULL"+(conditions.length?' AND '+conditions.join(' AND '):'')
 const by=q.get('sortBy')==='price'?"CAST(json_extract(body,'$.price') AS REAL)":'created_at'
 const direction=q.get('sortDirection')==='ASC'?'ASC':'DESC'
 let total,rows
 if(keyword){
  const terms=keyword==='手机'?['手机','iPhone','华为','小米','Redmi','OPPO','vivo','荣耀']:[keyword]
  const matches=terms.map(()=>'(instr(t,lower(?))>0 OR instr(d,lower(?))>0)').join(' OR ')
  // Parse descriptions once for aliases. Sort only IDs and hydrate one page.
  const result=await all(ctx.db,`
   WITH candidates AS ${terms.length>1?'MATERIALIZED ':''}(
    SELECT id,${by} sort_key,lower(title) t,lower(json_extract(body,'$.description')) d
    FROM records WHERE ${where}
   ), hits AS MATERIALIZED (SELECT id,sort_key FROM candidates WHERE ${matches}),
   page AS (SELECT * FROM hits ORDER BY sort_key ${direction},id DESC LIMIT ? OFFSET ?)
   SELECT totals.n,r.* FROM (SELECT COUNT(*) n FROM hits) totals
   LEFT JOIN page ON 1 LEFT JOIN records r ON r.id=page.id
   ORDER BY page.sort_key ${direction},page.id DESC
  `,[...values,...terms.flatMap(term=>[term,term]),size,p*size])
  total=result[0].n
  rows=result.filter(r=>r.id!=null)
 }else{
  ;({total,rows}=await recordPage(ctx.db,where,values,p,size,by+' '+direction))
 }
 return{content:await goodsDTOs(ctx,rows),totalElements:total,totalPages:Math.ceil(total/size),number:p,size,last:(p+1)*size>=total,first:p===0}
}
export async function goodsAccess(ctx,goodsId){const r=await get(ctx.db,'goods',id(goodsId));if(meetupOnly(ctx)&&!isAdmin(ctx.user)&&await one(ctx.db,"SELECT 1 FROM users WHERE id=? AND json_extract(profile,'$.qaCohort') IS NOT NULL",[r.owner_id]))fail(404,'商品已下架或不可查看');if(!['APPROVED','LOCKED','SOLD'].includes(r.state)&&r.owner_id!==ctx.user?.id&&!isAdmin(ctx.user))fail(404,'商品已下架或不可查看');return r;}
export async function catalogRoutes(ctx){const{path,method,db,body,params}=ctx;
 if(path==='/site/presentation'&&method==='GET'||path==='/admin/presentation'&&method==='GET'){const admin=path.startsWith('/admin/');if(admin)requireAdmin(ctx);const brand=await setting(db,'branding',defaultBrand);const banners=await all(db,"SELECT * FROM records WHERE kind='banner' AND deleted_at IS NULL ORDER BY CAST(json_extract(body,'$.sortOrder') AS INTEGER),id");return{branding:{...brand,version:brand.revision??0},banners:banners.filter(r=>admin||(r.state==='ENABLED'&&(!parse(r.body).startTime||parse(r.body).startTime<=now())&&(!parse(r.body).endTime||parse(r.body).endTime>=now()))).map(row)};}
 if(path==='/admin/presentation/branding'&&method==='PUT'){requireAdmin(ctx);const value={siteName:text(body.siteName,1,40),logoUrl:body.logoUrl,faviconUrl:body.faviconUrl};if(!safeMedia(value.logoUrl)||!safeMedia(value.faviconUrl))fail(400,'品牌图片地址不正确');const result=await saveSetting(db,'branding',value,body.version);await audit(ctx,'更新网站品牌','branding');return{...result,version:result.revision};}
 if(/^\/admin\/presentation\/banners(?:\/\d+)?$/.test(path)){requireAdmin(ctx);const number=path.split('/')[4];if(method==='GET')return number?row(await get(db,'banner',id(number))):(await all(db,"SELECT * FROM records WHERE kind='banner' AND deleted_at IS NULL ORDER BY json_extract(body,'$.sortOrder'),id")).map(row);const existing=number?await get(db,'banner',id(number)):null;if(method==='DELETE'){await softDelete(db,existing);await audit(ctx,'移除宣传',number);return null;}if(['PUT','POST'].includes(method)){const b=pick(body,['description','overline','buttonText','imageUrl','videoUrl','linkUrl','textTone','sortOrder','startTime','endTime','placement','motionEnabled','desktopEditorial','desktopImageUrl']);const title=text(body.title,1,100);if(!safeMedia(b.imageUrl)||b.videoUrl&&!safeMedia(b.videoUrl)||b.desktopImageUrl&&!safeMedia(b.desktopImageUrl))fail(400,'请先上传有效宣传素材');if(b.linkUrl&&!/^\/pages\/[A-Za-z0-9/_-]+(?:\?[^#\r\n]*)?$/.test(b.linkUrl))fail(400,'只支持有效的站内页面地址');for(const field of['startTime','endTime'])if(b[field])b[field]=new Date(b[field]+(/Z|[+-]\d\d:\d\d$/.test(b[field])?'':'+08:00')).toISOString();if(b.startTime&&b.endTime&&b.startTime>=b.endTime)fail(400,'结束时间须晚于开始时间');if(!['HOME','SHOWCASE','FEATURE','AUTH','MESSAGES','COMMUNITY'].includes(b.placement||'HOME'))fail(400,'宣传位置不正确');const state=body.status==='DISABLED'?'DISABLED':'ENABLED';const saved=existing?await update(db,existing,b,state,title):await create(db,'banner',b,{title,state});await audit(ctx,'保存宣传',saved.id);return row(saved);}}
 if(path==='/categories/tree'&&method==='GET')return categories(ctx);
 if(path==='/tags'&&method==='GET')return(await all(db,"SELECT * FROM records WHERE kind='tag' AND state='ACTIVE' AND deleted_at IS NULL ORDER BY id")).filter(r=>parse(r.body).enabled!==false).map(r=>({...row(r),name:r.title}));
 if(path==='/goods'&&method==='GET')return goodsList(ctx);
 if(path==='/goods/my'&&method==='GET')return goodsList(ctx,true);
 if(path==='/goods/pending'&&method==='GET'){requireAdmin(ctx);params.set('status','PENDING');return goodsList(ctx,false,true);}
 if(path==='/admin/catalog/goods'&&method==='GET'){requireAdmin(ctx);return goodsList(ctx,false,true);}
 const editMatch=path.match(/^\/goods\/(\d+)\/edit$/);
 if((path==='/goods'&&method==='POST') || (editMatch&&['GET','PUT'].includes(method))){
   const user=requireUser(ctx);
   const existing=editMatch?await get(db,'goods',id(editMatch[1])):null;
   if(existing){
     if(existing.owner_id!==user.id)fail(403,'只能编辑自己发布的商品');
     if(!['APPROVED','OFFLINE'].includes(existing.state))fail(409,'当前商品状态不允许编辑');
     if(method==='GET')return pick(row(existing),['id','revision','title','description','price','images','categoryId','tagIds','condition','goodsType','deliveryMethod','virtualDeliveryMode']);
     if(body.revision!==existing.revision)fail(409,'商品已有更新，请重新打开编辑页');
   }
   const title=text(body.title,2,100),description=text(body.description,1,5000),price=Number(body.price),category=await get(db,'category',id(body.categoryId));
   if(category.state!=='ACTIVE'||parse(category.body).enabled===false)fail(400,'该分类已停用');
   if(!Number.isFinite(price)||price<0.01||price>1000000)fail(400,'请输入有效的商品价格');
   if(!Array.isArray(body.images)||body.images.length<1||body.images.length>9||body.images.some(v=>!safeMedia(v)))fail(400,'请上传 1–9 张商品图片');
   const goodsType=body.goodsType??'PHYSICAL';
   if(!['PHYSICAL','VIRTUAL'].includes(goodsType))fail(400,'请选择有效的商品类型');
   const virtualDeliveryMode=goodsType==='VIRTUAL'?text(String(body.virtualDeliveryMode||'SERVICE'),1,40):null;
   if(goodsType==='VIRTUAL'&&!['SERVICE','DIGITAL_FILE','ACCOUNT_ITEM'].includes(virtualDeliveryMode))fail(400,'请选择有效的虚拟交付方式');
   if(meetupOnly(ctx)&&goodsType==='VIRTUAL')fail(409,'目前仅支持实物当面交易');
   const deliveryMethod=goodsType==='VIRTUAL'?'VIRTUAL':meetupOnly(ctx)?'SELF_PICKUP':body.deliveryMethod??'BOTH';
   if(goodsType==='PHYSICAL'&&!['EXPRESS','SELF_PICKUP','BOTH'].includes(deliveryMethod))fail(400,'请选择有效的交付方式');
   const b={description,price:Math.round(price*100)/100,categoryId:category.id,images:body.images,tagIds:[],condition:body.condition||'二手',goodsType,virtualDeliveryMode,deliveryMethod};
   for(const value of(body.tagIds||[]).slice(0,10)){const tag=await get(db,'tag',id(value));
   if(parse(tag.body).enabled!==false)b.tagIds.push(tag.id);}
   if(existing){
     // Keep the original identity, moderation state and transaction snapshots.
     const result=await run(db,`UPDATE records SET title=?,body=?,revision=revision+1,updated_at=?
       WHERE kind='goods' AND id=? AND owner_id=? AND revision=? AND deleted_at IS NULL
         AND state IN ('APPROVED','OFFLINE') AND NOT EXISTS(SELECT 1 FROM trade_locks WHERE goods_id=records.id)`,
       [title,JSON.stringify({...parse(existing.body),...b}),now(),existing.id,user.id,existing.revision]);
     if(result.meta.changes!==1)fail(409,'交易中或商品已有更新，请重新打开编辑页');
     const saved=await get(db,'goods',existing.id);
     if(saved.state==='APPROVED')ctx.execution.waitUntil(import('./extras.mjs').then(({indexGoods})=>indexGoods(ctx,saved)));
     return saved.id;
   }
   const record=await create(db,'goods',b,{ownerId:user.id,title,state:'APPROVED'});
   await notifyPublished(ctx,record);
   ctx.execution.waitUntil(import('./extras.mjs').then(({indexGoods})=>indexGoods(ctx,record)));
   return record.id;
 }
 if(path==='/goods/view-history'&&method==='GET'){const user=requireUser(ctx);const records=await all(db,"SELECT r.* FROM views v JOIN records r ON r.id=v.goods_id WHERE v.user_id=? AND r.deleted_at IS NULL ORDER BY v.last_seen DESC LIMIT 50",[user.id]);return goodsDTOs(ctx,records);}
 if(path==='/goods/view-history'&&method==='DELETE'){await run(db,'DELETE FROM views WHERE user_id=?',[requireUser(ctx).id]);return null;}
 const goodsMatch=path.match(/^\/(?:admin\/catalog\/)?goods\/(\d+)(?:\/(detail|view|similar|approve|offline|online))?$/);if(goodsMatch){const r=await goodsAccess(ctx,goodsMatch[1]),action=goodsMatch[2];if(method==='GET'&&!action||method==='GET'&&action==='detail'){await run(db,'INSERT INTO record_stats(record_id,views) VALUES(?,1) ON CONFLICT(record_id) DO UPDATE SET views=views+1',[r.id]);if(ctx.user)await run(db,'INSERT INTO views(user_id,goods_id,last_seen) VALUES(?,?,?) ON CONFLICT(user_id,goods_id) DO UPDATE SET last_seen=excluded.last_seen',[ctx.user.id,r.id,now()]);return goodsDTO(ctx,r);}if(action==='similar'&&method==='GET'){const records=await all(db,"SELECT * FROM records WHERE kind='goods' AND state='APPROVED' AND deleted_at IS NULL AND "+visibleSeller(ctx)+" AND id<>? ORDER BY CASE WHEN json_extract(body,'$.categoryId')=? THEN 0 ELSE 1 END,created_at DESC LIMIT 8",[r.id,parse(r.body).categoryId]);return goodsDTOs(ctx,records);}if(action==='view'&&method==='POST'){await run(db,'INSERT INTO record_stats(record_id,views) VALUES(?,1) ON CONFLICT(record_id) DO UPDATE SET views=views+1',[r.id]);return null;}if(action==='approve'&&method==='POST'){requireAdmin(ctx);await update(db,r,{...parse(r.body),rejectReason:body.rejectReason||null},body.approved?'APPROVED':'REJECTED');return null;}if(action==='offline'||action==='online'){if(r.owner_id!==requireUser(ctx).id&&!isAdmin(ctx.user))fail(403,'无权管理该商品');if(!['POST','PUT'].includes(method))return undefined;if(await one(db,'SELECT 1 FROM trade_locks WHERE goods_id=?',[r.id]))fail(409,'商品存在进行中的交易');return row(await update(db,r,parse(r.body),action==='online'?'APPROVED':'OFFLINE'));}if(method==='DELETE'){const u=requireUser(ctx);if(r.owner_id!==u.id&&!isAdmin(u))fail(403,'无权删除该商品');if(await one(db,'SELECT 1 FROM trade_locks WHERE goods_id=?',[r.id]))fail(409,'交易进行中，不能删除商品');await softDelete(db,r);return null;}}
 if(path==='/favorites'&&method==='GET'){const u=requireUser(ctx);const records=await all(db,"SELECT r.* FROM relations l JOIN records r ON l.target_id=r.id WHERE l.kind='favorite' AND l.user_id=? AND r.deleted_at IS NULL ORDER BY l.created_at DESC LIMIT 100",[u.id]);const values=await goodsDTOs(ctx,records);return{content:values,totalElements:values.length,totalPages:values.length?1:0,number:0,size:100,last:true};}
 const fav=path.match(/^\/favorites\/(\d+)(?:\/(check))?$/);if(fav){const user=requireUser(ctx),goodsId=id(fav[1]);await goodsAccess(ctx,goodsId);if(method==='GET')return!!await one(db,"SELECT 1 FROM relations WHERE kind='favorite' AND user_id=? AND target_id=?",[user.id,goodsId]);if(method==='POST')await run(db,"INSERT OR IGNORE INTO relations(kind,user_id,target_id,created_at) VALUES('favorite',?,?,?)",[user.id,goodsId,now()]);else if(method==='DELETE')await run(db,"DELETE FROM relations WHERE kind='favorite' AND user_id=? AND target_id=?",[user.id,goodsId]);else return undefined;return null;}
 return undefined;
}
async function notifyPublished(ctx,record){await create(ctx.db,'notification',{content:'商品已发布，可在我的发布中管理。',type:'GOODS',relatedId:record.id,isRead:false},{ownerId:record.owner_id,title:'发布成功',state:'UNREAD'});}
