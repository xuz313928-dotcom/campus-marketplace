import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {ref,computed,watch,effectScope} from 'vue';import {parse} from 'vue/compiler-sfc';import ts from 'typescript';
const source=ts.transpileModule(parse(readFileSync(new URL('../src/DashboardPanel.vue',import.meta.url),'utf8')).descriptor.scriptSetup.content.replace(/^import.*$/gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
function panel(api,can=()=>true){const scope=effectScope(),sessionVersion=ref(0),hooks={};const deps={ref,computed,watch,api,can,sessionVersion,defineProps:()=>({revision:0}),defineEmits:()=>()=>{},onBeforeUnmount:fn=>hooks.close=fn,onMounted:()=>{}};const value=scope.run(()=>new Function(...Object.keys(deps),source+';return{load,changePeriod,trendBusy,data,trend,categories,meetupCount,busy,error,panelErrors,days,chart,maximum,chartTicks,selectedMetric,visibleSeries,totals,selectMetric,categoryRows,categoryTotal,categoryShare,slices,lines,hasActivity,showDate};')(...Object.values(deps)));return{...value,sessionVersion,close(){hooks.close();scope.stop();}};}
const overview={totalUsers:3,todayNewUsers:1,totalGoods:4,todayNewGoods:2,totalOrders:0,todayNewOrders:0,totalRevenue:0};
test('趋势读取失败保留真实概览、分类和预约，不把局部错误变成空白工作台',async()=>{const p=panel(async path=>{if(path.includes('/trend'))throw Error('network');if(path.includes('/overview'))return overview;if(path.includes('/categories'))return{教材:2};return{totalElements:3};});try{await p.load();assert.equal(p.data.value.totalUsers,3);assert.equal(p.categories.value.教材,2);assert.equal(p.meetupCount.value,3);assert.ok(p.panelErrors.value.trend);assert.equal(p.error.value,'');assert.equal(p.busy.value,false);}finally{p.close();}});
test('没有交易查看权限时不请求受限接口，概览仍然展示，预约不伪装为零',async()=>{const calls=[],p=panel(async path=>{calls.push(path);return path.includes('/overview')?overview:path.includes('/trend')?{dates:[]}:{};},permission=>permission!=='system:order:view');try{await p.load();assert.ok(p.data.value);assert.equal(calls.length,3);assert.ok(calls.every(x=>!x.includes('/admin/trades')));assert.equal(p.meetupCount.value,null);}finally{p.close();}});
test('核心统计失败时明确报错，不沿用上次数据冒充刷新成功',async()=>{let failed=false;const p=panel(async path=>{if(path.includes('/overview')){if(failed)throw Error('statistics unavailable');return overview;}return{};});try{await p.load();failed=true;await p.load();assert.equal(p.data.value,null);assert.equal(p.error.value,'statistics unavailable');assert.equal(p.busy.value,false);}finally{p.close();}});
test('切换账号后迟到的概览响应不能回填',async()=>{let release;const pending=new Promise(resolve=>release=resolve),p=panel(()=>pending);try{const loading=p.load();p.sessionVersion.value++;release(overview);await loading;assert.equal(p.data.value,null);assert.equal(p.busy.value,false);}finally{p.close();}});


test('趋势刻度从零起且覆盖最大值，零计数保持为零，切换指标重新按真实数量计算',()=>{
 const p=panel(async()=>({}));try{
 p.trend.value={dates:['2026-11-29','2026-11-30'],userCounts:[0,2],goodsCounts:[0,100],orderCounts:[0,1]};
 assert.equal(p.chart.value[0].goods,0);assert.equal(p.maximum.value,100);assert.deepEqual(p.chartTicks.value,[100,75,50,25,0]);assert.equal(p.totals.value.goods,100);
 p.selectMetric('users');assert.equal(p.visibleSeries.value.length,1);assert.equal(p.maximum.value,4);assert.equal(p.totals.value.users,2);p.selectMetric('users');assert.equal(p.visibleSeries.value.length,3);assert.equal(p.maximum.value,100);
 p.trend.value={dates:['2026-11-30'],userCounts:[0],goodsCounts:[0],orderCounts:[0]};assert.equal(p.maximum.value,4);assert.ok(p.chartTicks.value.every(Number.isInteger));
 }finally{p.close();}
});
test('分类按数量排列并使用真实总数计算占比，全零分类不产生无效百分比',()=>{
 const p=panel(async()=>({}));try{p.categories.value={教材:10,数码:22,其他:0};assert.deepEqual(p.categoryRows.value.map(r=>r.name),['数码','教材','其他']);assert.equal(p.categoryTotal.value,32);assert.equal(p.categoryShare(22),68.75);p.categories.value={教材:0};assert.equal(p.categoryTotal.value,0);assert.equal(p.categoryShare(0),0);}finally{p.close();}
});

test('分类图只展示前五与其余，合计与明细一致，零值不产生扇区',()=>{
 const p=panel(async()=>({}));try{
  p.categories.value={A:119,B:19,C:19,D:18,E:13,F:13,G:9,H:9,I:8,J:8,K:0}
  assert.equal(p.slices.value.length,6)
  assert.equal(p.slices.value.at(-1).count,47)
  assert.equal(p.categoryRows.value.length,11)
  assert.equal(p.slices.value.reduce((n,s)=>n+s.count,0),235)
  const last=p.slices.value.at(-1)
  assert.ok(Math.abs(last.offset+last.share-100)<1e-8)
  p.categories.value={A:0};assert.deepEqual(p.slices.value,[])
  p.categories.value={A:1,B:0};assert.equal(p.slices.value[0].share,100)
 }finally{p.close()}
})
test('稀疏日期按原始位置画点，筛选无新增指标时单独展示空状态',()=>{
 const p=panel(async()=>({}));try{
  p.trend.value={dates:['2026-12-06','2026-12-07','2026-12-08'],userCounts:[0,0,0],goodsCounts:[93,0,0],orderCounts:[11,0,0]}
  assert.equal(p.hasActivity.value,true)
  assert.deepEqual(p.lines.value.find(s=>s.key==='goods').points,[[0,7],[50,100],[100,100]])
  p.selectMetric('users');assert.equal(p.hasActivity.value,false)
  p.trend.value={dates:['2026-12-09'],userCounts:[2],goodsCounts:[0],orderCounts:[0]}
  assert.deepEqual(p.lines.value[0].points,[[50,50]])
 }finally{p.close()}
})

test('时间轴保留起止日期，窄屏减少标签但不丢失每日数据',()=>{
 const p=panel(async()=>({}));try{
  for(const days of [7,14,30]){
   p.trend.value={dates:Array.from({length:days},(_,i)=>String(i))}
   const dates=narrow=>p.chart.value.filter((_,i)=>p.showDate(i,narrow))
   assert.equal(dates(true)[0].date,'0');assert.equal(dates(true).at(-1).date,String(days-1))
   assert.ok(dates(true).length<dates(false).length)
   assert.equal(p.lines.value[0].points.length,days)
  }
 }finally{p.close()}
})

test('分类返回慢时概览可用，连续切换天数只读趋势且旧响应不能覆盖新结果',async()=>{
 const calls=[],pending={}
 const p=panel(path=>{
  calls.push(path)
  if(path.includes('categories'))return new Promise(resolve=>pending.categories=resolve)
  if(path.includes('/trend'))return new Promise(resolve=>pending[path.split('=')[1]]=resolve)
  return Promise.resolve(path.includes('overview')?overview:{totalElements:2})
 })
 try{
  const initial=p.load()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(p.data.value.totalUsers,3)
  const short=p.changePeriod(7),long=p.changePeriod(30)
  assert.equal(p.trendBusy.value,true)
  pending[30]({dates:['最新']});await long
  pending[7]({dates:['较早']});pending[14]({dates:['原始']});pending.categories({书:1})
  await Promise.all([short,initial])
  assert.equal(p.chart.value[0].date,'最新')
  assert.equal(p.trendBusy.value,false)
  assert.equal(p.categoryTotal.value,1)
  assert.equal(calls.length,6)
 }finally{p.close()}
})
