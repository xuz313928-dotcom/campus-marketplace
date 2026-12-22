import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ref } from 'vue';
import ts from 'typescript';

const source=ts.transpileModule(readFileSync(new URL('../src/api.ts',import.meta.url),'utf8').replace(/^import .*$/gm,'').replace(/\bexport /g,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const response=(status,data,code=status)=>({status,ok:status>=200&&status<300,text:async()=>JSON.stringify({code,data})});
const ok=data=>response(200,data), unauthorized=()=>response(401,null);
test('统计 GET 仅重试临时连接和网关故障，拒绝访问和写入不重试',async()=>{
 for(const failure of [new TypeError('network'),response(522,null),{status:200,text:()=>Promise.reject(new Error())}]){
  let calls=0
  const h=harness(async()=>{if(++calls>1)return ok('loaded');if(failure instanceof Error)throw failure;return failure})
  assert.equal(await h.api('/admin/statistics/overview'),'loaded')
  assert.equal(calls,2)
 }
 for(const [method,status] of [['GET',403],['GET',429],['PUT',502],['POST',504]]){
  let calls=0
  const h=harness(async()=>{calls++;return response(status,null)})
  await assert.rejects(h.api('/admin/statistics/overview',method))
  assert.equal(calls,1)
 }
})

function harness(fetch, timers={setTimeout,clearTimeout},shared={}){
  const stored=shared.stored??new Map([['campus.admin.vue.session',JSON.stringify({accessToken:'a',refreshToken:'ra',userInfo:{id:'1'}})]]);
  const localStorage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value),removeItem:key=>stored.delete(key)};
  const api=new Function('ref','fetch','localStorage','setTimeout','clearTimeout','navigator',source+';return {api,session,sessionVersion,saveSession,date};')(ref,fetch,localStorage,timers.setTimeout,timers.clearTimeout,{locks:shared.locks});
  return {...api,stored,switch:(id='2')=>api.saveSession({accessToken:'b',refreshToken:'rb',userInfo:{id}})};
}

test('旧管理员成功响应晚到时不能返回给当前页面',async()=>{
  const pending=deferred(),h=harness(()=>pending.promise),result=h.api('/goods/pending');h.switch();pending.resolve(ok({content:[{id:'old'}]}));await assert.rejects(result,/账号已切换/);assert.equal(h.session.value.accessToken,'b');
});
test('旧管理员401晚到时不刷新或清除新管理员',async()=>{
  const pending=deferred(),calls=[],h=harness((...args)=>{calls.push(args);return pending.promise;});const result=h.api('/admin/trades');h.switch();pending.resolve(unauthorized());await assert.rejects(result,/账号已切换/);assert.equal(calls.length,1);assert.equal(h.session.value.accessToken,'b');assert.equal(h.sessionVersion.value,1);
});
test('响应头返回后读取body期间切换账号，仍拒绝旧结果',async()=>{
  const body=deferred(),started=deferred(),h=harness(async()=>({status:200,ok:true,text:()=>{started.resolve();return body.promise;}}));const result=h.api('/users');await started.promise;h.switch();body.resolve(JSON.stringify({code:200,data:{content:[]}}));await assert.rejects(result,/账号已切换/);
});
test('旧刷新成功晚到不能覆盖新登录',async()=>{
  const pending=deferred(),started=deferred();const h=harness(async url=>{if(url==='/api/auth/refresh'){started.resolve();return pending.promise;}return unauthorized();});const result=h.api('/users');await started.promise;h.switch();pending.resolve(ok({accessToken:'a2',refreshToken:'ra2'}));await assert.rejects(result,/账号已切换/);assert.equal(h.session.value.accessToken,'b');assert.equal(h.session.value.refreshToken,'rb');
});
test('旧刷新网络失败晚到不能清除新登录',async()=>{
  const pending=deferred(),started=deferred();const h=harness(async url=>{if(url==='/api/auth/refresh'){started.resolve();return pending.promise;}return unauthorized();});const result=h.api('/users');await started.promise;h.switch();pending.reject(new Error('network failed'));await assert.rejects(result,/账号已切换/);assert.equal(h.session.value.accessToken,'b');
});
test('同会话并发401只刷新一次，内部刷新不改变会话代次',async()=>{
  const pending=deferred(),started=deferred();let refreshes=0;const tokens=[];
  const h=harness(async(url,options)=>{if(url==='/api/auth/refresh'){refreshes++;started.resolve();assert.equal(options.headers.Authorization,undefined);return pending.promise;}tokens.push(options.headers.Authorization);return options.headers.Authorization==='Bearer a'?unauthorized():ok(url);});
  const one=h.api('/users'),two=h.api('/admin/trades');await started.promise;pending.resolve(ok({accessToken:'a2',refreshToken:'ra2'}));assert.deepEqual(await Promise.all([one,two]),['/api/users','/api/admin/trades']);assert.equal(refreshes,1);assert.deepEqual(tokens,['Bearer a','Bearer a','Bearer a2','Bearer a2']);assert.equal(h.sessionVersion.value,0);assert.equal(h.session.value.userInfo.id,'1');
});
test('慢旧令牌401优先用已经刷新的令牌重试，不二次刷新',async()=>{
  const pending=deferred();let refreshes=0;const h=harness(async(url,options)=>{if(url==='/api/auth/refresh'){refreshes++;return ok({accessToken:'a2'});}if(url==='/api/slow'&&options.headers.Authorization==='Bearer a')return pending.promise;return options.headers.Authorization==='Bearer a'?unauthorized():ok(url);});
  const slow=h.api('/slow');assert.equal(await h.api('/fast'),'/api/fast');pending.resolve(unauthorized());assert.equal(await slow,'/api/slow');assert.equal(refreshes,1);
});
test('本会话刷新过期才清除自己的登录，业务码40101也触发刷新',async()=>{
  let refreshes=0;const h=harness(async url=>{if(url==='/api/auth/refresh'){refreshes++;return unauthorized();}return response(200,null,40101);});await assert.rejects(h.api('/users'),/登录已过期/);assert.equal(refreshes,1);assert.equal(h.session.value,null);assert.equal(h.sessionVersion.value,1);assert.equal(h.stored.size,0);
});
test('同一管理员重新登录也是新会话，旧结果不可回填',async()=>{
  const pending=deferred(),h=harness(()=>pending.promise),result=h.api('/users');h.switch('1');pending.resolve(ok({content:[]}));await assert.rejects(result,/账号已切换/);assert.equal(h.sessionVersion.value,1);assert.equal(h.session.value.userInfo.id,'1');
});
const clock=()=>{
  let next=0;const tasks=new Map();
  return{
    setTimeout(fn,ms){const id=++next;tasks.set(id,{fn,ms});return id;},
    clearTimeout(id){tasks.delete(id);},
    get pending(){return [...tasks.values()];},
    fire(ms){const entries=[...tasks.entries()].filter(([,value])=>value.ms===ms);assert.equal(entries.length,1,'预期只有一个对应时限的请求');const [id,value]=entries[0];tasks.delete(id);value.fn();}
  };
};

test('统计超时中止首个连接，第二次仍受总预算约束且不再重发',async()=>{
  const timers=clock(),second=deferred(),signals=[]
  const h=harness(async(_,options)=>{
    signals.push(options.signal)
    if(signals.length===2)second.resolve()
    return new Promise(()=>{})
  },timers)
  const rejected=assert.rejects(h.api('/admin/statistics/trend?days=7'),/超时/)
  timers.fire(8000)
  await second.promise
  assert.equal(signals[0].aborted,true)
  timers.fire(12000)
  await rejected
  assert.equal(signals.length,2)
  assert.equal(signals[1].aborted,true)
  assert.equal(timers.pending.length,0)
})

test('普通写请求20秒超时会中止连接，保留登录且不自动重试',async()=>{
  const timers=clock();let calls=0,signal;
  const h=harness(async(url,options)=>{calls++;signal=options.signal;return new Promise(()=>{});},timers);
  const result=h.api('/goods/12/review','POST',{approved:true});
  const rejected=assert.rejects(result,/超时.*核对结果/);
  assert.equal(timers.pending[0]?.ms,20_000);timers.fire(20_000);await rejected;
  assert.equal(signal.aborted,true);assert.equal(calls,1);assert.equal(h.session.value.accessToken,'a');assert.equal(h.sessionVersion.value,0);assert.equal(timers.pending.length,0);
});

test('AI连通测试允许35秒，训练允许120秒且均不会自动重提',async()=>{
  for(const [path,ms,pattern] of [['/admin/algorithms/assistant/config/test',35_000,/AI.*超时/],['/admin/algorithms/train',120_000,/训练.*超时/]]){
    const timers=clock();let calls=0;
    const h=harness(()=>{calls++;return new Promise(()=>{});},timers);
    const result=h.api(path,'POST',{revision:'revision'}),rejected=assert.rejects(result,pattern);
    assert.equal(timers.pending[0]?.ms,ms);timers.fire(ms);await rejected;
    assert.equal(calls,1);assert.equal(h.session.value.accessToken,'a');
  }
});

test('收到响应头后正文卡住，也会在同一20秒时限内结束',async()=>{
  const timers=clock(),started=deferred();let signal;
  const h=harness(async(url,options)=>{signal=options.signal;return{status:200,ok:true,text:()=>{started.resolve();return new Promise(()=>{});}};},timers);
  const result=h.api('/admin/overview'),rejected=assert.rejects(result,/请求超时/);
  await started.promise;timers.fire(20_000);await rejected;assert.equal(signal.aborted,true);assert.equal(timers.pending.length,0);
});

test('请求完成会清除计时器，不会晚到中止成功响应',async()=>{
  const timers=clock();let signal;
  const h=harness(async(url,options)=>{signal=options.signal;return ok({total:7});},timers);
  assert.deepEqual(await h.api('/admin/overview'),{total:7});assert.equal(timers.pending.length,0);assert.equal(signal.aborted,false);
});

test('刷新token临时网络失败保留会话，下一次操作可以重新刷新成功',async()=>{
  let refreshes=0;
  const h=harness(async(url,options)=>{
    if(url==='/api/auth/refresh'){refreshes++;if(refreshes===1)throw new TypeError('token-secret connection failed');return ok({accessToken:'a2',refreshToken:'ra2'});}
    return options.headers.Authorization==='Bearer a'?unauthorized():ok('recovered');
  });
  await assert.rejects(h.api('/users'),error=>/网络/.test(error.message)&&!error.message.includes('token-secret'));
  assert.equal(h.session.value.accessToken,'a');assert.equal(h.sessionVersion.value,0);assert.equal(h.stored.size,1);
  assert.equal(await h.api('/users'),'recovered');assert.equal(refreshes,2);assert.equal(h.session.value.accessToken,'a2');
});

test('刷新token超时保留登录，无访问token的重提且超时提示不含令牌',async()=>{
  const timers=clock(),started=deferred();let refreshes=0;
  const h=harness(async url=>{if(url==='/api/auth/refresh'){refreshes++;started.resolve();return new Promise(()=>{});}return unauthorized();},timers);
  const result=h.api('/users'),rejected=assert.rejects(result,/登录状态更新超时/);
  await started.promise;timers.fire(20_000);await rejected;
  assert.equal(refreshes,1);assert.equal(h.session.value.refreshToken,'ra');assert.equal(h.sessionVersion.value,0);
});

test('刷新token服务故障或响应格式异常不会误登出，也不展示原始服务响应',async()=>{
  const failures=[
    response(503,null),
    response(429,null),
    {status:502,ok:false,text:async()=>'<html>token-secret</html>'},
    {status:200,ok:true,text:async()=>JSON.stringify({code:200,data:{refreshToken:'token-secret'}})},
    {status:500,ok:false,text:async()=>JSON.stringify({code:500,message:'token-secret'})}
  ];
  for(const failure of failures){
    const h=harness(async url=>url==='/api/auth/refresh'?failure:unauthorized());
    await assert.rejects(h.api('/users'),error=>!error.message.includes('token-secret'));
    assert.equal(h.session.value.accessToken,'a');assert.equal(h.sessionVersion.value,0);assert.equal(h.stored.size,1);
  }
});

test('刷新token明确账号封禁或删除会清除失效会话',async()=>{
  for(const code of [40301,40401]){
    const h=harness(async url=>url==='/api/auth/refresh'?response(200,null,code):unauthorized());
    await assert.rejects(h.api('/users'),/重新登录/);
    assert.equal(h.session.value,null);assert.equal(h.stored.size,0);
  }
});

test('旧会话超时不能清空新会话且优先报告账号已切换',async()=>{
  const timers=clock(),h=harness(()=>new Promise(()=>{}),timers);
  const result=h.api('/users'),rejected=assert.rejects(result,/账号已切换/);h.switch();timers.fire(20_000);await rejected;
  assert.equal(h.session.value.accessToken,'b');assert.equal(h.sessionVersion.value,1);
});

test('刷新临时失败的同会话并发请求共享一次刷新但均保留登录',async()=>{
  const pending=deferred(),started=deferred();let calls=0;
  const h=harness(async url=>{if(url==='/api/auth/refresh'){calls++;started.resolve();return pending.promise;}return unauthorized();});
  const one=h.api('/users'),two=h.api('/admin/trades');
  const results=Promise.allSettled([one,two]);await started.promise;pending.resolve(response(503,null));
  const settled=await results;assert.deepEqual(settled.map(item=>item.status),['rejected','rejected']);
  assert.equal(calls,1);assert.equal(h.session.value.accessToken,'a');assert.equal(h.sessionVersion.value,0);
});


test('知识库multipart保留原FormData，刷新令牌后重提不丢文件或误设JSON类型',async()=>{
 const body=new FormData();body.append('file',new File(['实际文档'],'规则.txt'));body.append('title','规则');body.append('clientRequestId','stable-id');const calls=[];
 const h=harness(async(url,options)=>{calls.push({url,options});if(url==='/api/auth/refresh')return ok({accessToken:'a2'});return options.headers.Authorization==='Bearer a'?unauthorized():ok({id:'1'});});
 assert.deepEqual(await h.api('/admin/knowledge/documents','POST',body),{id:'1'});const uploads=calls.filter(call=>call.url==='/api/admin/knowledge/documents');assert.equal(uploads.length,2);for(const call of uploads){assert.equal(call.options.body,body);assert.equal(call.options.headers['Content-Type'],undefined)}assert.equal(uploads[1].options.headers.Authorization,'Bearer a2');
});
test('知识库上传120秒与检索45秒时限区分，超时不自动重复上传',async()=>{
 for(const [path,ms] of [['/admin/knowledge/documents',120_000],['/admin/knowledge/search',45_000]]){
  const timers=clock();let calls=0;const h=harness(()=>{calls++;return new Promise(()=>{});},timers);const result=h.api(path,'POST',path.endsWith('/documents')?new FormData():{question:'规则',limit:5}),rejected=assert.rejects(result,/超时/);assert.equal(timers.pending[0].ms,ms);timers.fire(ms);await rejected;assert.equal(calls,1);assert.equal(h.session.value.accessToken,'a');
 }
});

test('后台在途同URL读取合并，完成后刷新重新请求，写操作独立发送',async()=>{const pending=deferred();let reads=0,writes=0;const h=harness(async(url,options)=>{if(options.method==='GET'){reads++;return pending.promise;}writes++;return ok(null);});const first=h.api('/users'),second=h.api('/users');assert.equal(reads,1);pending.resolve(ok({content:[]}));await Promise.all([first,second]);await h.api('/users');assert.equal(reads,2);await Promise.all([h.api('/users/1','PUT',{}),h.api('/users/1','PUT',{})]);assert.equal(writes,2);});
test('后台写入隔断正在进行的旧读取，不复用写前请求',async()=>{const older=deferred(),newer=deferred();let reads=0;const h=harness((url,options)=>options.method==='GET'?(++reads===1?older.promise:newer.promise):Promise.resolve(ok(null)));const a=h.api('/users');await h.api('/users/1','PUT',{});const b=h.api('/users');assert.equal(reads,2);older.resolve(ok({version:'before'}));assert.equal((await a).version,'before');newer.resolve(ok({version:'after'}));assert.equal((await b).version,'after');});

test('原始UTC研究时间按上海时区显示，含毫秒与午夜日期转换',()=>{
 const h=harness(async()=>ok({}));assert.equal(h.date('2026-12-04T05:36:42.123Z'),'2026-12-04 13:36:42');assert.equal(h.date('2026-12-03T16:00:00Z'),'2026-12-04 00:00:00');
});
test('显式正负偏移转换到上海，跨年与跨日仍保留准确年月日',()=>{
 const h=harness(async()=>ok({}));assert.equal(h.date('2026-12-31T18:30:59-05:00'),'2027-01-01 07:30:59');assert.equal(h.date('2026-12-04T02:30:15+14:00'),'2026-12-03 20:30:15');assert.equal(h.date('2026-12-04T13:36:42+08:00'),'2026-12-04 13:36:42');
});
test('无时区Olist历史时间和已转换中国时间保持原值，不再额外加八小时',()=>{
 const h=harness(async()=>ok({}));assert.equal(h.date('2018-06-01T10:00:00'),'2018-06-01 10:00:00');assert.equal(h.date('2026-12-04 13:36:42'),'2026-12-04 13:36:42');assert.equal(h.date('2018-06-01T10:00:00.123456'),'2018-06-01 10:00:00');
});
test('缺失或无效的显式时区时间安全返回，不能让页面格式化抛错',()=>{
 const h=harness(async()=>ok({}));assert.equal(h.date(null),'—');assert.equal(h.date(undefined),'—');assert.equal(h.date(''),'—');assert.equal(h.date('invalidZ'),'—');assert.equal(h.date('2026-12-04T25:00:00+08:00'),'—');assert.doesNotThrow(()=>h.date('not a date'));
});
test('两个后台标签共享刷新锁，过期令牌只轮换一次且正常续期不清空页面',async()=>{
 const stored=new Map([['campus.admin.vue.session',JSON.stringify({accessToken:'a',refreshToken:'ra',userInfo:{id:'1'}})]]),pending=deferred(),started=deferred();let queue=Promise.resolve(),refreshes=0;
 const locks={request(name,work){assert.equal(name,'campus-admin-refresh');const next=queue.then(work);queue=next.catch(()=>{});return next}};
 const fetch=async(url,options)=>{if(url==='/api/auth/refresh'){refreshes++;started.resolve();return pending.promise}return options.headers.Authorization==='Bearer a2'?ok(url):unauthorized()};
 const one=harness(fetch,undefined,{stored,locks}),two=harness(fetch,undefined,{stored,locks});const requests=Promise.all([one.api('/users'),two.api('/admin/trades')]);await started.promise;pending.resolve(ok({accessToken:'a2',refreshToken:'ra2'}));assert.deepEqual(await requests,['/api/users','/api/admin/trades']);assert.equal(refreshes,1);assert.equal(one.session.value.accessToken,'a2');assert.equal(two.session.value.accessToken,'a2');assert.equal(one.sessionVersion.value,0);assert.equal(two.sessionVersion.value,0);
});

test('新请求复用另一标签已更新的令牌，不再提交旧刷新令牌',async()=>{
 const calls=[],h=harness(async(url,options)=>{calls.push(options.headers.Authorization);return ok('current')});h.stored.set('campus.admin.vue.session',JSON.stringify({accessToken:'newer',refreshToken:'newer-refresh',userInfo:{id:'1'}}));assert.equal(await h.api('/users'),'current');assert.deepEqual(calls,['Bearer newer']);assert.equal(h.sessionVersion.value,0);
});

test('其他标签换账号后，旧响应不能回填也不能覆盖新登录',async()=>{
 const pending=deferred(),h=harness(()=>pending.promise),job=h.api('/users');h.stored.set('campus.admin.vue.session',JSON.stringify({accessToken:'other',refreshToken:'other-refresh',userInfo:{id:'2'}}));pending.resolve(ok({from:'old-account'}));await assert.rejects(job,/账号已切换/);assert.equal(h.session.value.userInfo.id,'2');assert.equal(h.session.value.accessToken,'other');assert.equal(h.sessionVersion.value,1);
});

test('其他标签退出后，旧成功响应不会恢复已退出的会话',async()=>{
 const pending=deferred(),h=harness(()=>pending.promise),job=h.api('/users');h.stored.delete('campus.admin.vue.session');pending.resolve(ok({from:'old-account'}));await assert.rejects(job,/账号已切换/);assert.equal(h.session.value,null);assert.equal(h.stored.size,0);
});

test('仲裁和审批退款为渠道验签查单预留时间且不自动重发',async()=>{
 for(const [path,verb] of [['/admin/disputes/6/arbitrate','POST'],['/admin/refunds/ARB6-test/approve','PUT']]){
  const timers=clock();let calls=0
  const h=harness(()=>{calls++;return new Promise(()=>{})},timers)
  const rejected=assert.rejects(h.api(path,verb,{}),/超时.*核对/)
  assert.equal(timers.pending[0]?.ms,60_000);timers.fire(60_000);await rejected;assert.equal(calls,1)
 }
})

test('原单重试为渠道二次查单预留时间，超时不重发退款',async()=>{
 const timers=clock();let calls=0
 const h=harness(()=>{calls++;return new Promise(()=>{})},timers)
 const rejected=assert.rejects(h.api('/admin/refunds/ARB6-test/approve','PUT',{operation:'retry',revision:2}),/超时.*核对/)
 assert.equal(timers.pending[0]?.ms,80_000);timers.fire(80_000);await rejected;assert.equal(calls,1)
})
