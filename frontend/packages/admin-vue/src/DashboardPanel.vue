<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { api, sessionVersion, amount, type Row } from './api'
import { can } from './access'
import { User, Goods, Tickets, Calendar, Wallet } from '@element-plus/icons-vue'
import './dashboard.css'
const props=defineProps<{revision:number,canManageSite?:boolean}>()
const emit=defineEmits<{navigate:[key:string]}>()
const data=ref<Row|null>(null),trend=ref<Row>({}),categories=ref<Row>({}),meetupCount=ref<number|null>(null),busy=ref(false),error=ref(''),days=ref(14)
const panelErrors=ref<Row>({})
const canReadTrades=computed(()=>can('system:order:view'))
let sequence=0,alive=true
const trendBusy=ref(false),categoryBusy=ref(false)
let trendSequence=0
function current(request:number,version:number){
 return alive&&request===sequence&&version===sessionVersion.value
}
async function loadTrend(){
 const request=++trendSequence,version=sessionVersion.value
 const active=()=>alive&&request===trendSequence&&version===sessionVersion.value
 trendBusy.value=true;delete panelErrors.value.trend
 try{
  const result=await api('/admin/statistics/trend?days='+days.value)
  if(active())trend.value=result||{}
 }catch{
  if(active()){trend.value={};panelErrors.value.trend='趋势暂未同步，请重试'}
 }finally{if(active())trendBusy.value=false}
}
async function loadCategories(){
 const request=sequence,version=sessionVersion.value
 categoryBusy.value=true;delete panelErrors.value.categories
 try{
  const result=await api('/admin/statistics/categories')
  if(current(request,version))categories.value=result||{}
 }catch{
  if(current(request,version)){categories.value={};panelErrors.value.categories='分类分布暂未同步，请重试'}
 }finally{if(current(request,version))categoryBusy.value=false}
}
async function load(){
 const request=++sequence,version=sessionVersion.value
 busy.value=true;error.value='';panelErrors.value={};meetupCount.value=null
 async function overview(){
  try{
   const result=await api('/admin/statistics/overview')
   if(!current(request,version))return
   if(!result||typeof result!=='object'||Array.isArray(result))throw new Error('概览数据未完整返回')
   data.value=result
  }catch(e){
   if(current(request,version)){
    data.value=null;error.value=(e as Error).message
   }
  }finally{if(current(request,version))busy.value=false}
 }
 async function meetups(){
  if(!canReadTrades.value)return
  let count
  try{count=(await api('/admin/trades?type=MEETUP&page=0&size=1'))?.totalElements}catch{}
  if(!current(request,version))return
  if(Number.isSafeInteger(count)&&count>=0)meetupCount.value=count
  else panelErrors.value.meetups='预约数量暂未同步'
 }
 await Promise.all([overview(),loadTrend(),loadCategories(),meetups()])
}
const chart=computed(()=>Array.isArray(trend.value.dates)?trend.value.dates.map((day:string,i:number)=>({date:day,users:trend.value.userCounts?.[i]||0,goods:trend.value.goodsCounts?.[i]||0,orders:trend.value.orderCounts?.[i]||0})):[])
const series=[{key:'users',label:'用户',color:'#485db8'},{key:'goods',label:'商品',color:'#e41943'},{key:'orders',label:'线上订单',color:'#168e82'}] as const
const selectedMetric=ref('all')
const visibleSeries=computed(()=>series.filter(item=>selectedMetric.value==='all'||item.key===selectedMetric.value))
const totals=computed(()=>Object.fromEntries(series.map(item=>[item.key,chart.value.reduce((sum:number,row:Row)=>sum+Number(row[item.key]),0)])))
const maximum=computed(()=>{
 const peak=Math.max(1,...chart.value.flatMap((row:Row)=>visibleSeries.value.map(item=>Number(row[item.key]))))
 const rough=peak/4,magnitude=10**Math.floor(Math.log10(rough))
 const nice=[1,2,2.5,5,10].find(value=>value*magnitude>=rough)??10
 return Math.max(1,Math.ceil(nice*magnitude))*4
})
const chartTicks=computed(()=>Array.from({length:5},(_,i)=>maximum.value*(4-i)/4))
const categoryRows=computed(()=>Object.entries(categories.value).map(([name,value])=>({name,count:Number(value)})).filter(row=>Number.isFinite(row.count)&&row.count>=0).sort((a,b)=>b.count-a.count))
const categoryTotal=computed(()=>categoryRows.value.reduce((sum,row)=>sum+row.count,0))
function categoryShare(value:number){return categoryTotal.value?value/categoryTotal.value*100:0}
function selectMetric(key:string){selectedMetric.value=selectedMetric.value===key?'all':key}
function trendDescription(row:Row){return row.date+'，'+series.map(item=>item.label+' '+row[item.key]).join('，')}
const hoverDay=ref<number|null>(null)
const hoverSlice=ref<number|null>(null)
const dailyView=ref(false), categoryView=ref(false)
const hasActivity=computed(()=>visibleSeries.value.some(item=>totals.value[item.key]>0))
const lines=computed(()=>visibleSeries.value.map(item=>({
 ...item,
 points:chart.value.map((row:Row,i:number)=>[
  chart.value.length===1?50:i*100/(chart.value.length-1),
  100-Number(row[item.key])*100/maximum.value
 ])
})))
const palette=['#e41943','#485db8','#168e82','#e8a137','#9481d7','#c3cad6']
const slices=computed(()=>{
 const rows=categoryRows.value.filter(row=>row.count>0)
 const groups=rows.slice(0,5)
 if(rows.length>5)groups.push({name:'其余分类',count:rows.slice(5).reduce((sum,row)=>sum+row.count,0)})
 let offset=0
 return groups.map((row,index)=>{
  const share=categoryShare(row.count)
  const slice={...row,share,offset,color:palette[index]}
  offset+=share
  return slice
 })
})
const highlighted=computed(()=>hoverSlice.value===null?null:slices.value[hoverSlice.value])
function changePeriod(period:number){
 if(period===days.value)return
 days.value=period
 hoverDay.value=null;dailyView.value=false
 return loadTrend()
}
function showDate(i:number,narrow=false){
 const last=chart.value.length-1
 const step=(last>14?5:last>6?2:1)*(narrow?2:1)
 return i===0||i===last||(i%step===0 && last-i>=Math.ceil(step*.6))
}
const shortcuts=[{key:'refunds',name:'退款处理',permission:'system:order:view'},{key:'reports',name:'举报处理',permission:'system:report:handle'}]
watch(()=>props.revision,load)
watch(sessionVersion,()=>{++sequence;++trendSequence;trendBusy.value=false;categoryBusy.value=false;selectedMetric.value='all';data.value=null;trend.value={};categories.value={};panelErrors.value={};meetupCount.value=null;busy.value=false;error.value=''},{flush:'sync'})
onBeforeUnmount(()=>{alive=false;++sequence})
onMounted(load)
</script>
<template>
 <el-alert v-if="error" title="概览加载失败" :description="error" type="error" :closable="false" show-icon><el-button link @click="load">重试</el-button></el-alert>
 <el-skeleton v-if="busy&&!data" :rows="10" animated/>
 <div v-else-if="data" class="dashboard" :aria-busy="busy">
  <section class="overview-cards">
   <article><div class="metric-label"><span>注册用户</span><span class="metric-icon"><el-icon><User/></el-icon></span></div><strong>{{data.totalUsers}}</strong><small>今日新增 <b>{{data.todayNewUsers}}</b></small><button v-if="can('system:user:view')" type="button" class="metric-open" aria-label="查看注册用户" @click="emit('navigate','users')"></button></article>
   <article><div class="metric-label"><span>全部商品</span><span class="metric-icon"><el-icon><Goods/></el-icon></span></div><strong>{{data.totalGoods}}</strong><small>今日发布 <b>{{data.todayNewGoods}}</b></small><button v-if="can('system:goods:view')" type="button" class="metric-open" aria-label="查看全部商品" @click="emit('navigate','inventory')"></button></article>
   <article><div class="metric-label"><span>线上订单</span><span class="metric-icon"><el-icon><Tickets/></el-icon></span></div><strong>{{data.totalOrders}}</strong><small>今日新增 <b>{{data.todayNewOrders}}</b></small><button v-if="can('system:order:view')" type="button" class="metric-open" aria-label="查看线上订单" @click="emit('navigate','trades')"></button></article>
   <article><div class="metric-label"><span>线下预约</span><span class="metric-icon"><el-icon><Calendar/></el-icon></span></div><strong>{{meetupCount??'—'}}</strong><small>{{!canReadTrades?'需交易查看权限':panelErrors.meetups||'包含全部状态'}}</small><button v-if="can('system:order:view')" type="button" class="metric-open" aria-label="查看线下预约" @click="emit('navigate','reservations')"></button></article>
   <article><div class="metric-label"><span>线上成交额</span><span class="metric-icon"><el-icon><Wallet/></el-icon></span></div><strong>{{amount(data.totalRevenue)}}</strong><small>已完成订单</small></article>
  </section>
  <nav v-if="canManageSite||can('system:post:approve')||shortcuts.some(s=>can(s.permission))" class="overview-shortcuts" aria-label="常用操作"><span>常用操作</span><div class="quick-actions"><el-button v-if="canManageSite" @click="emit('navigate','promotions')">更新宣传</el-button><el-button v-if="can('system:post:approve')" @click="emit('navigate','community')">审核动态</el-button><el-button v-for="s in shortcuts.filter(s=>can(s.permission))" :key="s.key" @click="emit('navigate',s.key)">{{s.name}}</el-button><el-button v-if="canManageSite" @click="emit('navigate','support')">客服会话</el-button></div></nav>
  <div class="overview-grid" :class="{'has-daily-table':dailyView}">
   <section class="table-card trend-card">
    <div class="chart-heading">
     <h3>新增趋势</h3>
     <div class="period-control" role="group" aria-label="统计时间范围">
      <button v-for="period in [7,14,30]" :key="period" :aria-pressed="days===period" @click="changePeriod(period)">近{{period}}天</button>
     </div>
    </div>
    <el-skeleton v-if="trendBusy" :rows="6" animated aria-label="加载趋势"/>
    <el-alert v-else-if="panelErrors.trend" :title="panelErrors.trend" type="warning" :closable="false" show-icon><el-button link @click="loadTrend">重试</el-button></el-alert>
    <template v-else-if="chart.length">
     <div class="trend-metrics" role="group" aria-label="选择趋势指标">
      <button v-for="item in series" :key="item.key" :style="{'--series-color':item.color}"
       :aria-pressed="selectedMetric==='all'||selectedMetric===item.key" :class="{'is-selected':selectedMetric===item.key}"
       @click="selectMetric(item.key)">
       <span><i/>{{item.label}}</span><b>{{totals[item.key]}}</b>
      </button>
     </div>
     <div v-if="hasActivity" class="trend-plot" :style="{'--axis': maximum.toString().length+'ch'}">
      <div v-for="(tick,index) in chartTicks" :key="tick" class="trend-gridline" :style="{top:index*25+'%'}" aria-hidden="true"><span>{{tick}}</span></div>
      <svg class="trend-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
       <defs>
        <linearGradient v-for="line in lines" :key="line.key" :id="'area-'+line.key" x1="0" x2="0" y1="0" y2="1">
         <stop :stop-color="line.color" stop-opacity=".17"/><stop offset="1" :stop-color="line.color" stop-opacity=".01"/>
        </linearGradient>
       </defs>
       <g v-for="line in lines" :key="line.key">
        <polygon v-if="chart.length>1" :points="'0,100 '+line.points.join(' ')+' 100,100'" :fill="'url(#area-'+line.key+')'"/>
        <polyline :points="line.points.join(' ')" :stroke="line.color" stroke-width="2.4" stroke-linejoin="round" fill="none" vector-effect="non-scaling-stroke"/>
       </g>
      </svg>
      <div v-for="(row,i) in chart" :key="row.date" class="trend-day" :class="{'is-current':hoverDay===i}"
       :style="{left:lines[0].points[i][0]+'%',width:100/Math.max(1,chart.length-1)+'%'}"
       tabindex="0" :aria-label="trendDescription(row)" @mouseenter="hoverDay=i" @focus="hoverDay=i" @mouseleave="hoverDay=null" @blur="hoverDay=null" @keydown.esc="hoverDay=null">
       <i v-for="line in lines" :key="line.key" :style="{top:line.points[i][1]+'%',background:line.color}" aria-hidden="true"/>
       <span v-if="showDate(i)" class="trend-date" :class="{'hide-narrow':!showDate(i,true)}">{{row.date.slice(5).replace('-','/')}}</span>
       <div v-if="hoverDay===i" class="trend-tip" :class="{'tip-left':i>=chart.length/2}" aria-hidden="true">
        <strong>{{row.date}}</strong>
        <span v-for="line in lines" :key="line.key"><i :style="{background:line.color}"/>{{line.label}}<b>{{row[line.key]}}</b></span>
       </div>
      </div>
     </div>
     <div v-else class="trend-empty">近{{days}}天暂无新增{{selectedMetric==='all'?'记录':visibleSeries[0].label}}</div>
     <footer class="chart-footer">
      <span>{{chart[0].date.replaceAll('-','/')}} 至 {{chart[chart.length-1].date.slice(5).replace('-','/')}}</span>
      <button :aria-expanded="dailyView" @click="dailyView=!dailyView">{{dailyView?'收起明细':'每日明细'}}</button>
     </footer>
     <el-table v-if="dailyView" :data="chart" max-height="320" class="daily-table">
      <el-table-column prop="date" label="日期" min-width="110"/>
      <el-table-column v-for="item in series" :key="item.key" :prop="item.key" :label="item.label" align="right" :min-width="item.key==='orders'?96:72"/>
     </el-table>
    </template>
    <el-empty v-else-if="!busy" description="暂无趋势记录" :image-size="64"/>
   </section>
   <section class="table-card category-card">
    <div class="chart-heading">
     <h3>商品分类分布</h3>
     <button v-if="categoryRows.length" :aria-pressed="categoryView" @click="categoryView=!categoryView;hoverSlice=null">{{categoryView?'返回分布':'全部分类'}}</button>
    </div>
    <el-skeleton v-if="categoryBusy" :rows="6" animated aria-label="加载分类"/>
    <el-alert v-else-if="panelErrors.categories" :title="panelErrors.categories" type="warning" :closable="false" show-icon><el-button link @click="loadCategories">重试</el-button></el-alert>
    <el-table v-else-if="categoryView&&categoryRows.length" :data="categoryRows" max-height="390">
     <el-table-column prop="name" label="分类" min-width="110"/>
     <el-table-column prop="count" label="数量" align="right"/>
     <el-table-column label="占比" align="right"><template #default="{row}">{{categoryShare(row.count).toFixed(1)}}%</template></el-table-column>
    </el-table>
    <div v-else-if="slices.length" class="category-content">
     <div class="distribution">
      <svg viewBox="0 0 120 120" aria-hidden="true">
       <circle v-for="(slice,index) in slices" :key="index" cx="60" cy="60" r="49" fill="none" transform="rotate(-90 60 60)"
        pathLength="100" :stroke="slice.color" :stroke-dasharray="(slice.share-Math.min(slice.share*.1,slices.length===1?0:.55))+' 100'"
        :stroke-dashoffset="-slice.offset" :class="{'is-active':hoverSlice===index}"
        @mouseenter="hoverSlice=index" @mouseleave="hoverSlice=null"/>
      </svg>
      <div><strong>{{highlighted?.count??categoryTotal}}</strong><span>{{highlighted?.name??'商品总数'}}</span></div>
     </div>
     <ul class="category-key">
      <li v-for="(slice,index) in slices" :key="index" tabindex="0" :class="{'is-active':hoverSlice===index}"
       @mouseenter="hoverSlice=index" @mouseleave="hoverSlice=null" @focus="hoverSlice=index" @blur="hoverSlice=null">
       <i :style="{background:slice.color}"/><span :title="slice.name">{{slice.name}}</span><b>{{slice.count}} 件</b><span>{{slice.share.toFixed(1)}}%</span>
      </li>
     </ul>
    </div>
    <el-empty v-else description="暂无分类数据" :image-size="70"/>
   </section>
  </div>
 </div>
</template>
