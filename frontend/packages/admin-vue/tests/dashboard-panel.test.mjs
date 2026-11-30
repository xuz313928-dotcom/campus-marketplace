import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {ref,computed,watch,effectScope} from 'vue';import {parse} from 'vue/compiler-sfc';import ts from 'typescript';
const source=ts.transpileModule(parse(readFileSync(new URL('../src/DashboardPanel.vue',import.meta.url),'utf8')).descriptor.scriptSetup.content.replace(/^import.*$/gm,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
function panel(api,can=()=>true){const scope=effectScope(),sessionVersion=ref(0),hooks={};const deps={ref,computed,watch,api,can,sessionVersion,defineProps:()=>({revision:0}),defineEmits:()=>()=>{},onBeforeUnmount:fn=>hooks.close=fn,onMounted:()=>{}};const value=scope.run(()=>new Function(...Object.keys(deps),source+';return{load,data,trend,categories,meetupCount,busy,error,panelErrors,days,chart,maximum,chartTicks,selectedMetric,visibleSeries,totals,selectMetric,categoryRows,categoryTotal,categoryShare};')(...Object.values(deps)));return{...value,sessionVersion,close(){hooks.close();scope.stop();}};}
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
