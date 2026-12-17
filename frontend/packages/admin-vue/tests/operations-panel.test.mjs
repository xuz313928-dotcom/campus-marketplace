import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { computed, reactive, ref, watch, effectScope } from 'vue'
import { parse } from 'vue/compiler-sfc'
import ts from 'typescript'
function compile(source){return ts.transpileModule(source.replace(/^import .*$/gm,'').replace(/^export /gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText}
const definitions=compile(readFileSync(new URL('../src/resources.ts',import.meta.url),'utf8'))
const {resources,resourceUrl,formPayload,displayLabels,opts}=new Function(definitions+';return {resources,resourceUrl,formPayload,displayLabels,opts}')()
const source=compile(parse(readFileSync(new URL('../src/OperationsPanel.vue',import.meta.url),'utf8')).descriptor.scriptSetup.content)
function panel(key,api,can=()=>true){
 const scope=effectScope(),sessionVersion=ref(0),messages=[]
 const deps={FormData,computed,reactive,ref,watch,onMounted:()=>{},onBeforeUnmount:()=>{},defineProps:()=>({resourceKey:key,revision:0}),api,sessionVersion,resources,resourceUrl,formPayload,displayLabels,opts,can,date:String,amount:String,label:String,tone:()=>'',safeUrl:String,ElMessage:{success:x=>messages.push(x),error:x=>messages.push(x)},ElMessageBox:{confirm:async()=>{}}}
 const result=scope.run(()=>new Function(...Object.keys(deps),source+';return {recordLinkKey,primaryDetailFields,referenceDetailFields,detailFieldName,mobileStatus,mobileFields,listColumns,detailFields,uploadIcon,uploadingIcon,load,search,resetFilters,filtersChanged,hasAppliedFilters,dateRange,rows,page,total,count,visibleRows,filters,applied,error,busy,edit,editing,editId,form,save,saving,formError,inspect,drawer,detail,decide,decision,reason,submitDecision,text,openViolation,violation,violationAction,violationReason,banDays,violationError,violationValid,submitViolation,lookupUser,targetId,target,selectedRoles,assignRoles};')(...Object.values(deps)))
 return {...result,messages,sessionVersion,close:()=>scope.stop()}
}
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve}}
test('全部商品查询使用管理接口，筛选条件正确编码并从零开始分页',()=>{
 const u=resourceUrl(resources.inventory,{keyword:'教材 & 数码',status:'OFFLINE'},3)
 const parsed=new URL(u,'http://test')
 assert.equal(parsed.pathname,'/admin/catalog/goods');assert.equal(parsed.searchParams.get('keyword'),'教材 & 数码');assert.equal(parsed.searchParams.get('status'),'OFFLINE');assert.equal(parsed.searchParams.get('page'),'2')
})
test('角色编辑只提交描述和权限，不覆盖不可编辑的角色名称',()=>{
 assert.deepEqual(formPayload(resources.roles,{name:'ROLE_AUDITOR',description:'审核',permissions:['system:goods:view']},true),{description:'审核',permissions:['system:goods:view']})
})
test('分类表单把一级分类的空上级转换为 null',()=>{
 assert.equal(formPayload(resources.categories,{name:'测试',description:'',parentId:'',sortOrder:0},false).parentId,null)
})
test('本地列表搜索覆盖全部记录并重置分页',async()=>{
 const p=panel('campuses',async()=>Array.from({length:35},(_,id)=>({id,name:'校园'+id})))
 try{await p.load();p.page.value=2;p.filters.keyword='校园34';p.search();await Promise.resolve();assert.equal(p.page.value,1);assert.equal(p.count.value,1);assert.equal(p.visibleRows.value[0].id,34)}finally{p.close()}
})
test('较早筛选请求晚到不能覆盖较新的查询结果',async()=>{
 const old=deferred(),fresh=deferred();let calls=0;const p=panel('inventory',()=>++calls===1?old.promise:fresh.promise)
 try{const a=p.load();const b=p.load();fresh.resolve({content:[{id:2}],totalElements:1});await b;old.resolve({content:[{id:1}],totalElements:1});await a;assert.equal(p.rows.value[0].id,2)}finally{p.close()}
})
test('账号切换清理详情和编辑表单，旧请求不能回填',async()=>{
 const pending=deferred();const p=panel('roles',()=>pending.promise)
 try{p.editing.value=true;p.rows.value=[{id:1}];const result=p.inspect({id:1});p.sessionVersion.value++;pending.resolve({id:1,name:'旧账号角色'});await result;assert.equal(p.detail.value,null);assert.equal(p.editing.value,false);assert.deepEqual(p.rows.value,[])}finally{p.close()}
})
test('保存失败保留表单并呈现服务器原因',async()=>{
 const p=panel('tags',async()=>{throw new Error('标签名称已存在')})
 try{await p.edit();p.form.name='重复标签';await p.save();assert.equal(p.editing.value,true);assert.equal(p.formError.value,'标签名称已存在');assert.equal(p.saving.value,false)}finally{p.close()}
})
test('评价审核使用当前交易类型，提交理由并刷新列表',async()=>{
 const calls=[];const p=panel('reviews',async(...args)=>{calls.push(args);return{content:[],totalElements:0}})
 try{p.applied.value.type='ONLINE';p.decide({id:9},'HIDDEN','隐藏评价');p.reason.value='含有无关的攻击性言论';await p.submitDecision();assert.deepEqual(calls[0],['/admin/catalog/reviews/ONLINE/9/status','PUT',{status:'HIDDEN',reason:'含有无关的攻击性言论'}]);assert.equal(p.decision.value,null);assert.equal(calls.length,2)}finally{p.close()}
})
test('短处理原因不会发出商品处理请求',async()=>{
 let calls=0;const p=panel('inventory',async()=>calls++)
 try{p.decide({id:9,status:'APPROVED'},'OFFLINE','下架');p.reason.value='短';await p.submitDecision();assert.equal(calls,0)}finally{p.close()}
})
test('角色分配切换查询编号后清除旧用户，防止错配',async()=>{
 const p=panel('roles',async()=>({id:1,username:'a',roles:['ROLE_STUDENT']}))
 try{p.targetId.value='1';await p.lookupUser();assert.equal(p.target.value.id,1);p.targetId.value='2';await Promise.resolve();assert.equal(p.target.value,null);assert.deepEqual(p.selectedRoles.value,[])}finally{p.close()}
})

test('商品管理恢复商品直接上架，并保留处理原因',async()=>{
 const calls=[];const p=panel('inventory',async(...args)=>{calls.push(args);return{content:[],totalElements:0}})
 try{p.decide({id:9,status:'OFFLINE'},'APPROVED','重新上架');p.reason.value='已修改不合规的商品描述';await p.submitDecision();assert.deepEqual(calls[0],['/admin/catalog/goods/9/status','PUT',{status:'APPROVED',reason:'已修改不合规的商品描述'}]);assert.equal(p.decision.value,null)}finally{p.close()}
})
test('历史待处理与在售状态只在商品管理采用商品状态文案',()=>{
 const p=panel('inventory',async()=>{}),q=panel('reports',async()=>{})
 try{assert.equal(p.text('PENDING','status'),'历史待处理');assert.equal(p.text('APPROVED','status'),'在售');assert.notEqual(q.text('PENDING','status'),'历史待处理')}finally{p.close();q.close()}
})
test('违规警告只提交商品编号和处理依据，成功后关闭旧详情并刷新真实列表',async()=>{
 const calls=[];const p=panel('inventory',async(...args)=>{calls.push(args);return{content:[{id:8,status:'OFFLINE'}],totalElements:1}})
 try{p.drawer.value=true;p.detail.value={id:8,status:'APPROVED'};p.openViolation({id:8,sellerId:123,status:'APPROVED'});p.violationReason.value='  商品描述含有禁止发布的信息  ';await p.submitViolation();assert.deepEqual(calls[0],['/admin/catalog/goods/8/violation','POST',{action:'WARN',reason:'商品描述含有禁止发布的信息'}]);assert.equal(p.violation.value,null);assert.equal(p.drawer.value,false);assert.equal(p.rows.value[0].status,'OFFLINE');assert.equal(calls.length,2)}finally{p.close()}
})
test('违规封禁允许明确选择永久封禁，不接收客户端卖家编号',async()=>{
 const calls=[];const p=panel('inventory',async(...args)=>{calls.push(args);return{content:[],totalElements:0}})
 try{p.openViolation({id:8,sellerId:123,status:'OFFLINE'});p.violationAction.value='BAN';p.banDays.value=0;p.violationReason.value='多次发布虚假商品且已核实';await p.submitViolation();assert.deepEqual(calls[0],['/admin/catalog/goods/8/violation','POST',{action:'BAN',reason:'多次发布虚假商品且已核实',days:0}])}finally{p.close()}
})
test('没有账号封禁权限时，即使修改操作值也不能提交封禁',async()=>{
 const calls=[];const p=panel('inventory',async(...a)=>calls.push(a),permission=>permission!=='system:user:ban')
 try{p.openViolation({id:8,status:'APPROVED'});p.violationAction.value='BAN';p.violationReason.value='违规商品需要进一步处理';assert.equal(p.violationValid.value,false);await p.submitViolation();assert.equal(calls.length,0);assert.notEqual(p.violation.value,null)}finally{p.close()}
})
test('无商品处理权限或锁定及已售出的商品不能从商品管理执行违规处理',async()=>{
 for(const status of ['LOCKED','SOLD']){const p=panel('inventory',async()=>assert.fail('不得发出请求'));try{p.openViolation({id:8,status});assert.equal(p.violation.value,null);assert.match(p.messages[0],/交易纠纷/)}finally{p.close()}}
 const p=panel('inventory',async()=>assert.fail('不得发出请求'),()=>false);try{p.openViolation({id:8,status:'APPROVED'});assert.equal(p.violation.value,null)}finally{p.close()}
})
test('违规原因和封禁天数必须合法，失败保留原处理内容',async()=>{
 const p=panel('inventory',async()=>{throw new Error('该商品已在交易中，请通过纠纷处理')})
 try{p.openViolation({id:8,status:'PENDING'});p.violationReason.value='短';assert.equal(p.violationValid.value,false);p.violationReason.value='违'.repeat(201);assert.equal(p.violationValid.value,false);p.violationReason.value='确认商品存在不合规信息';p.violationAction.value='BAN';for(const days of [-1,3651,1.5,null]){p.banDays.value=days;assert.equal(p.violationValid.value,false)}p.banDays.value=7;assert.equal(p.violationValid.value,true);await p.submitViolation();assert.notEqual(p.violation.value,null);assert.equal(p.violationReason.value,'确认商品存在不合规信息');assert.match(p.violationError.value,/交易中/);assert.equal(p.saving.value,false)}finally{p.close()}
})
test('违规处理禁止重复提交，账号切换后旧响应不能关闭新账号的处理窗口',async()=>{
 const pending=deferred(),calls=[];const p=panel('inventory',(...a)=>{calls.push(a);return pending.promise})
 try{p.openViolation({id:8,status:'APPROVED'});p.violationReason.value='确认商品存在不合规信息';const first=p.submitViolation();await p.submitViolation();assert.equal(calls.length,1);p.sessionVersion.value++;assert.equal(p.violation.value,null);p.openViolation({id:9,status:'APPROVED'});p.violationReason.value='这是新账号录入的处理原因';pending.resolve({});await first;assert.equal(p.violation.value.id,9);assert.equal(p.violationReason.value,'这是新账号录入的处理原因');assert.equal(calls.length,1);assert.deepEqual(p.messages,[])}finally{p.close()}
})

test('锁定商品不能通过普通下架入口提交，恢复也不能再送往待审核',async()=>{
 const p=panel('inventory',async()=>assert.fail('不得发出请求'))
 try{p.decide({id:9,status:'LOCKED'},'OFFLINE','下架');assert.equal(p.decision.value,null);p.decide({id:9,status:'OFFLINE'},'PENDING','恢复');assert.equal(p.decision.value,null);p.decide({id:9,status:'OFFLINE'},'APPROVED','上架');p.reason.value='已'.repeat(201);await p.submitDecision();assert.notEqual(p.decision.value,null)}finally{p.close()}
})

test('分类图片上传使用公共商品图片存储，并通过分类保存提交实际地址',async()=>{let uploadBody,saved;const h=panel('categories',async(path,method,body)=>{if(path==='/files/upload'){uploadBody=body;return{url:'/uploads/goods/category.png'};}if(method==='POST'){saved=body;return 8;}return[];});try{await h.edit();h.form.name='文具办公';await h.uploadIcon({target:{value:'selected',files:[new File(['image'],'icon.png',{type:'image/png'})]}});assert.equal(uploadBody.get('category'),'goods');assert.equal(h.form.iconUrl,'/uploads/goods/category.png');await h.save();assert.equal(saved.iconUrl,'/uploads/goods/category.png');}finally{h.close();}});
test('管理员切换后丢弃旧图片上传结果，错误格式不发送上传',async()=>{const pending=deferred();let uploads=0;const h=panel('categories',async(path)=>{if(path==='/files/upload'){uploads++;return pending.promise;}return[];});try{await h.edit();await h.uploadIcon({target:{value:'',files:[new File(['svg'],'icon.svg',{type:'image/svg+xml'})]}});assert.equal(uploads,0);const upload=h.uploadIcon({target:{value:'',files:[new File(['png'],'icon.png',{type:'image/png'})]}});h.sessionVersion.value++;pending.resolve({url:'/uploads/goods/old.png'});await upload;assert.notEqual(h.form.iconUrl,'/uploads/goods/old.png');assert.equal(h.uploadingIcon.value,false);}finally{h.close();}});


test('重置清空已提交与未提交筛选、日期和页码，再查询真实资源',async()=>{
 const calls=[],p=panel('logs',async path=>{calls.push(path);return{content:[],totalElements:0};});
 try{p.page.value=3;p.filters.keyword='旧关键词';p.filters.operatorId='9';p.filters.status='PENDING';p.dateRange.value=['2026-01-01T00:00:00','2026-02-01T00:00:00'];p.search();await Promise.resolve();assert.equal(p.filtersChanged.value,true);p.resetFilters();await Promise.resolve();assert.equal(p.page.value,1);assert.equal(p.filtersChanged.value,false);const last=new URL(calls.at(-1),'https://test.invalid');for(const key of ['keyword','operatorId','status','startTime','endTime'])assert.equal(last.searchParams.has(key),false);
 }finally{p.close();}
});


test('未提交筛选草稿不显示已筛选，提交和清除后状态与实际列表一致',async()=>{
 const p=panel('inventory',async()=>({content:[],totalElements:0}));
 try{p.filters.keyword='数码';assert.equal(p.filtersChanged.value,true);assert.equal(p.hasAppliedFilters.value,false);p.search();await Promise.resolve();assert.equal(p.hasAppliedFilters.value,true);p.filters.keyword='';assert.equal(p.hasAppliedFilters.value,true);p.resetFilters();await Promise.resolve();assert.equal(p.hasAppliedFilters.value,false);}finally{p.close();}
});


test('支付详情读取 order 包装中的真实字段，不能显示空白抽屉或零金额',async()=>{
 const p=panel('payments',async()=>({order:{id:42,orderNo:'PAY-42',actualAmount:123.45,status:'PAID'},logs:[{id:8}]}));
 try{await p.inspect({orderNo:'PAY-42'});assert.equal(p.detail.value.orderNo,'PAY-42');assert.equal(p.detail.value.amount,123.45);assert.equal(p.detail.value.paymentLogs.length,1);}finally{p.close();}
});

test('运营列表仅显示摘要字段，商品详情保留卖家与商品类型等完整资料',async()=>{
 const p=panel('inventory',async()=>({content:[],totalElements:0}));try{assert.deepEqual(p.listColumns.value.map(x=>x.key),['title','price','stock','status','createdAt']);await p.inspect({id:9,title:'真实记录',sellerId:7,goodsType:'PHYSICAL',price:20});assert.equal(p.detail.value.sellerId,7);assert.ok(p.detailFields.value.includes('goodsType'));assert.ok(p.detailFields.value.includes('sellerId'))}finally{p.close()}
})


test('操作日志卡片显示真实执行结果，不把记录启用状态当成操作结果，也不重复操作名称',()=>{
 const p=panel('logs',async()=>null);try{const row={title:'复核申诉',operatorName:'admin',actionType:'复核申诉',result:'SUCCESS',status:'ACTIVE'};assert.equal(p.mobileStatus(row),'成功');assert.equal(p.mobileStatus({status:'ACTIVE'}),'—');assert.deepEqual(p.mobileFields(row),[{label:'操作人',value:'admin'}]);}finally{p.close();}
});


test('操作日志详情保留操作类型、结果、时间和依据，移除通用记录状态和重复名称',async()=>{
 const p=panel('logs',async()=>null);try{await p.inspect({id:1,title:'处理争议',actionType:'处理争议',status:'ACTIVE',result:'SUCCESS',createdAt:'2026-12-06',updatedAt:'2026-12-06',details:'完整处理依据'});for(const key of ['actionType','result','createdAt','details'])assert.ok(p.detailFields.value.includes(key));for(const key of ['title','status','updatedAt'])assert.equal(p.detailFields.value.includes(key),false);}finally{p.close();}
});


test('详情先显示业务内容，关联编号折叠后仍保留全部可追溯资料',async()=>{
 const p=panel('inventory',async()=>null);try{await p.inspect({id:9,title:'教材',price:20,sellerId:7,goodsType:'PHYSICAL',status:'APPROVED',createdAt:'2026-12-10',updatedAt:'2026-12-10'});assert.ok(p.primaryDetailFields.value.includes('title'));assert.ok(p.primaryDetailFields.value.includes('price'));assert.equal(p.primaryDetailFields.value.includes('sellerId'),false);assert.deepEqual(p.referenceDetailFields.value,['id','sellerId','updatedAt']);assert.deepEqual(new Set([...p.primaryDetailFields.value,...p.referenceDetailFields.value]),new Set(p.detailFields.value));}finally{p.close();}
});

test('有可点击记录名称的列表只选一个详情入口，其余列表保留查看详情',()=>{
 for(const [key,expected] of [['inventory','title'],['payments','orderNo'],['categories','name'],['reviews',''],['logs','']]){const p=panel(key,async()=>null);try{assert.equal(p.recordLinkKey.value,expected);}finally{p.close();}}
});

test('评价详情显示交易类型，通知详情保持通知类型',()=>{
 const p=panel('reviews',async()=>null),q=panel('notifications',async()=>null);try{assert.equal(p.detailFieldName('type'),'交易类型');assert.equal(q.detailFieldName('type'),'通知类型');}finally{p.close();q.close();}
});


test('支付详情不重复商品名与金额，交付字段留在更多信息且支付主体保持可见',async()=>{
 const p=panel('payments',async()=>({order:{id:42,title:'包装名称',goodsTitle:'实际商品',price:20,actualAmount:19,status:'PAID',goodsType:'VIRTUAL',virtualDeliveryMode:'SERVICE',paymentMethod:'ALIPAY',orderNo:'PAY-42'},logs:[]}));try{await p.inspect({orderNo:'PAY-42'});assert.equal(p.detailFields.value.includes('title'),false);assert.equal(p.detailFields.value.includes('price'),false);for(const key of ['goodsTitle','amount','status','orderNo','paymentMethod'])assert.ok(p.primaryDetailFields.value.includes(key));for(const key of ['goodsType','virtualDeliveryMode'])assert.ok(p.referenceDetailFields.value.includes(key));}finally{p.close();}
});

test('清空日志时间段不抛错且不保留旧时间',async()=>{
 const p=panel('logs',async()=>({content:[],totalElements:0}))
 try{
  p.dateRange.value=['2026-01-01','2026-01-02'];p.search()
  p.dateRange.value=null;p.search()
  assert.equal(p.filtersChanged.value,false);assert.equal(p.hasAppliedFilters.value,false)
 }finally{p.close()}
})
test('本地分类刷新后收回空页，筛选在已有记录中完成',async()=>{
 let reads=0
 const p=panel('categories',async()=>{reads++;return [{id:1,name:'书籍'}]})
 try{
  p.page.value=2;await p.load();assert.equal(p.page.value,1)
  p.filters.keyword=' 书籍 ';p.search()
  assert.equal(p.visibleRows.value.length,1);assert.equal(reads,1)
 }finally{p.close()}
})
