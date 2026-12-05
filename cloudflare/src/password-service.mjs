import{trainControlled,maintainControlled}from'./controlled-risk.mjs';
import{passwordHash,authenticate}from'./auth.mjs';
import{one,get,parse,update,requireUser,requireAdmin,json,id}from'./db.mjs';
import{trainRisk,scoreActive,maintainRiskModel}from'./risk-model.mjs';
import{storeDocument}from'./knowledge-store.mjs';
import{docView,indexKnowledge,indexKnowledgeStep,refreshKnowledge}from'./ai.mjs';
// Account-owned binding only. Expensive work runs outside the Free HTTP Worker CPU budget.
export class PasswordHasher{
 constructor(state,env){this.state=state;this.env=env;}
 context(request,path){return{request,path,method:'POST',db:this.env.DB,env:this.env,user:null,body:{},params:new URLSearchParams(),execution:{waitUntil:p=>this.state.waitUntil(p)}};}
 async fetch(request){if(request.method!=='POST')return new Response(null,{status:405});const path=new URL(request.url).pathname;
 try{if(path==='/hash'){const b=await request.json();if(typeof b.value!=='string'||b.value.length<1||b.value.length>32||typeof b.salt!=='string'||!/^[a-f0-9]{32}$/.test(b.salt))return new Response(null,{status:400});return Response.json({hash:await passwordHash(b.value,b.salt)},{headers:{'Cache-Control':'no-store'}});}
 if(path==='/knowledge/job'){const {documentId}=await request.json();const r=await get(this.env.DB,'knowledge',id(documentId));if(r.state==='INDEXING'){await this.state.storage.put('knowledgeJob',{documentId:r.id,failures:0});await this.state.storage.setAlarm(Date.now()+1000);}return Response.json({accepted:true});}
 // This endpoint is reachable only through the private Durable Object binding.
 if(path==='/risk/maintain'){const ctx=this.context(request,'/internal/risk/maintain');return json({...await maintainRiskModel(ctx),controlled:await maintainControlled(ctx)});}
 const ctx=this.context(request,path.startsWith('/risk/')?'/admin/algorithms/train':path==='/knowledge/upload'?'/admin/knowledge/documents':'/algorithms/risk');await authenticate(ctx);
 if(path==='/risk/controlled/train'){requireAdmin(ctx);return json(await trainControlled(ctx));}
 if(path==='/risk/train'){requireAdmin(ctx);return json(await trainRisk(ctx));}
 if(path==='/risk/score'){requireUser(ctx);const b=await request.json();return json(await scoreActive(ctx,b.features||{}));}
 if(path==='/knowledge/upload'){requireAdmin(ctx);const record=await storeDocument(ctx);await indexKnowledge(ctx,record);return json(docView(record));}
 return new Response(null,{status:404});
 }catch(error){const status=error.status||503;return new Response(JSON.stringify({code:status,message:error.status?error.message:'云端计算任务暂不可用',data:null}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});}}
 async alarm(){const job=await this.state.storage.get('knowledgeJob');if(!job)return;const ctx=this.context(new Request('https://tasks.internal/knowledge/job',{method:'POST'}),'/internal/knowledge');try{let r=await get(ctx.db,'knowledge',job.documentId);if(r.state!=='INDEXING'){await this.state.storage.delete('knowledgeJob');return;}await indexKnowledgeStep(ctx,r.id);await refreshKnowledge(ctx,r.id);r=await get(ctx.db,'knowledge',r.id);if(r.state==='INDEXING'){await this.state.storage.put('knowledgeJob',{documentId:r.id,failures:0});await this.state.storage.setAlarm(Date.now()+3000);}else await this.state.storage.delete('knowledgeJob');}catch(error){const failures=(job.failures||0)+1;if(failures<5){await this.state.storage.put('knowledgeJob',{...job,failures});await this.state.storage.setAlarm(Date.now()+Math.min(60000,failures*10000));}else{const r=await get(ctx.db,'knowledge',job.documentId);await update(ctx.db,r,{...parse(r.body),enabled:false,error:'索引服务多次未完成，请检查免费额度或模型服务后重建'},'FAILED');await this.state.storage.delete('knowledgeJob');}}}
}
