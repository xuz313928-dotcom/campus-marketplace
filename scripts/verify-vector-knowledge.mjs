import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {createInterface} from 'node:readline/promises';
import {fileURLToPath} from 'node:url';

// Uses the actual platform rules and real services. Credentials stay in process environment.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const base=process.env.KNOWLEDGE_TEST_API||'http://127.0.0.1:8200/api';
const records=[];
async function api(route,{token,method='GET',body,expected=200}={}){
  const form=body instanceof FormData;
  const response=await fetch(base+route,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(!form&&body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:form?body:JSON.stringify(body),signal:AbortSignal.timeout(120_000)});
  const payload=await response.json();
  if(expected!==200){assert.ok(response.status===expected||payload.code===expected||Math.floor(payload.code/100)===expected,route+' must reject access');return null;}
  if(!response.ok||payload.code!==200)throw Error(`${route} failed: HTTP ${response.status}, code ${payload.code}`);
  return payload.data;
}
async function login(name,password){
  assert.ok(password,'Supply test credentials via environment');
  const captcha=await api('/captcha/image');
  const image=Buffer.from(captcha.imageBase64.replace(/^data:image\/[^;]+;base64,/,''),'base64');
  const imagePath=path.join(root,'backend/.runtime/knowledge-login-captcha.png');
  await fs.writeFile(imagePath+'.tmp',image);assert.ok(image.length>100);await fs.rename(imagePath+'.tmp',imagePath);
  console.log('CAPTCHA_IMAGE '+imagePath);
  const input=createInterface({input:process.stdin,output:process.stdout});
  let code;try{code=await input.question('Enter the displayed captcha: ');}finally{input.close();}
  const verified=await api('/captcha/verify',{method:'POST',body:{type:'image',captchaId:captcha.captchaId,captchaCode:code.trim()}});
  const value=await api('/auth/login',{method:'POST',body:{username:name,password,captchaToken:verified.captchaToken}});
  assert.ok(value.accessToken,'Authentication did not return an access token');return value.accessToken;
}
function passed(name,details={}){const entry={check:name,passed:true,...details};records.push(entry);console.log(JSON.stringify(entry));}
async function main(){
  const admin=await login(process.env.KNOWLEDGE_TEST_ADMIN||'admin',process.env.KNOWLEDGE_TEST_ADMIN_PASSWORD);
  const student=await login(process.env.KNOWLEDGE_TEST_STUDENT||'student1',process.env.KNOWLEDGE_TEST_STUDENT_PASSWORD);
  const state=await api('/admin/knowledge/status',{token:admin});assert.equal(state.ready,true);assert.equal(state.engine,'QDRANT');assert.equal(state.dimensions,512);passed('real-runtime',{engine:state.engine,model:state.model,dimensions:state.dimensions});
  await api('/admin/knowledge/documents',{token:student,expected:403});passed('student-cannot-administer');
  const source=JSON.parse(await fs.readFile(path.join(root,'backend/src/main/resources/knowledge/platform-rules.json'),'utf8'));
  const title='校园交易与信用使用指南（系统规则）';
  const text=`# ${title}\n规则版本：${source.version}\n\n`+source.rules.map(rule=>`## ${rule.title}\n${rule.text}`).join('\n\n');
  const hash=crypto.createHash('sha256').update(text).digest('hex').slice(0,20);
  function upload(){const form=new FormData();form.set('title',title);form.set('clientRequestId','platform-guide-'+hash);form.set('file',new Blob([text],{type:'text/plain'}),'platform-guide.md');return api('/admin/knowledge/documents',{token:admin,method:'POST',body:form});}
  let doc=await upload();const id=doc.id;
  async function waitReady(){const deadline=Date.now()+120_000;while(Date.now()<deadline){const detail=await api('/admin/knowledge/documents/'+id,{token:admin});doc=detail.document;if(doc.status==='READY')return detail;if(doc.status==='FAILED')throw Error('Indexing failed; see admin knowledge panel');await new Promise(r=>setTimeout(r,1000));}throw Error('Indexing did not finish in 120 seconds');}
  async function publish(enabled){doc=await api(`/admin/knowledge/documents/${id}/enabled`,{token:admin,method:'PUT',body:{enabled,expectedRevision:doc.revision}});assert.equal(doc.enabled,enabled);}
  let detail=await waitReady();assert.equal(doc.chunkCount,detail.chunks.length);assert.equal(doc.indexedChunkCount,doc.chunkCount);passed('upload-and-real-index',{documentId:id,chunkCount:doc.chunkCount});
  if(doc.enabled)await publish(false);
  await api('/knowledge/documents/'+id,{token:student,expected:404});passed('draft-not-public');
  await publish(true);
  const previousId=process.env.KNOWLEDGE_TEST_PREVIOUS_DOCUMENT_ID;
  if(previousId&&previousId!==id){
    assert.match(previousId,/^[1-9]\d*$/);
    const previous=await api('/admin/knowledge/documents/'+previousId,{token:admin});
    assert.equal(previous.document.title,title);assert.equal(previous.document.filename,'platform-guide.txt');
    if(previous.document.enabled)await api('/admin/knowledge/documents/'+previousId+'/enabled',{token:admin,method:'PUT',body:{enabled:false,expectedRevision:previous.document.revision}});
    passed('previous-guide-retained-as-unpublished',{documentId:previousId});
  }
  const question='我俩见面把东西给对方后，还需要在软件里做什么？';
  const search=await api('/admin/knowledge/search',{token:admin,method:'POST',body:{question,limit:5}});
  console.log(JSON.stringify({retrievalStatus:search.status,hitScores:search.hits.map(hit=>({chunkNo:hit.chunkNo,score:hit.score}))}));
  assert.equal(search.vectorUsed,true);assert.ok(search.hits.some(hit=>String(hit.documentId)===id&&hit.text.includes('确认')),'Chinese paraphrase did not retrieve confirmation guidance');passed('semantic-paraphrase-retrieval',{hitCount:search.hits.length,bestScore:search.hits[0]?.score,elapsedMs:search.elapsedMs});
  const irrelevant=await api('/admin/knowledge/search',{token:admin,method:'POST',body:{question:'火星上能种西瓜吗？',limit:5}});
  assert.equal(irrelevant.vectorUsed,true);assert.equal(irrelevant.hits.length,0);passed('unrelated-question-is-not-forced-into-a-hit');
  const credit=await api('/admin/knowledge/search',{token:admin,method:'POST',body:{question:'信用什么时候会增加？',limit:5}});
  assert.ok(credit.hits.some(hit=>hit.text.includes('7天')));passed('credit-question-retrieves-observation-rule');
  const answer=await api('/algorithms/assistant',{token:student,method:'POST',body:{question}});
  assert.equal(answer.retrieval?.vectorUsed,true);assert.ok(answer.citations.some(item=>item.path===`/pages/knowledge/detail?id=${id}`),'Student answer omitted document citation');assert.ok(answer.answer.includes('确认'),'Student answer did not use source content');passed('student-answer-with-real-source',{mode:answer.mode});
  const published=await api('/knowledge/documents/'+id,{token:student});assert.equal(published.title,title);assert.equal(published.chunks.length,doc.chunkCount);assert.equal(published.filename,undefined);passed('student-can-read-published-text');
  const duplicate=await upload();assert.equal(duplicate.id,id);passed('idempotent-upload');
  await publish(false);
  const hidden=await api('/admin/knowledge/search',{token:admin,method:'POST',body:{question,limit:5}});assert.ok(hidden.hits.every(hit=>String(hit.documentId)!==id));
  await api('/knowledge/documents/'+id,{token:student,expected:404});passed('disable-removes-public-access-and-search');
  doc=await api(`/admin/knowledge/documents/${id}/index`,{token:admin,method:'POST',body:{expectedRevision:doc.revision}});assert.equal(doc.enabled,false);
  await waitReady();await publish(true);passed('reindex-and-republish',{documentId:id});
  const after=await api('/admin/knowledge/search',{token:admin,method:'POST',body:{question,limit:5}});assert.ok(after.hits.some(hit=>String(hit.documentId)===id));passed('rebuilt-generation-is-searchable');
  const summary={completedAt:new Date().toISOString(),kind:'real-service-api-verification',browserVerified:false,documentId:id,sourceVersion:source.version,checks:records};
  const target=path.join(root,'backend/.runtime/vector-knowledge-verification.json');await fs.writeFile(target+'.tmp',JSON.stringify(summary,null,2)+'\n');JSON.parse(await fs.readFile(target+'.tmp','utf8'));await fs.rename(target+'.tmp',target);
}
main().catch(error=>{console.error('Knowledge verification failed: '+error.message);process.exitCode=1;});
