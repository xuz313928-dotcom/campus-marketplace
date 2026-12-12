<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { api, sessionVersion, amount, type Row } from './api'
import { can } from './access'
import { User, Goods, Tickets, Calendar } from '@element-plus/icons-vue'
import './dashboard.css'
const props=defineProps<{revision:number}>()
const emit=defineEmits<{navigate:[key:string]}>()
const data=ref<Row|null>(null),trend=ref<Row>({}),categories=ref<Row>({}),meetupCount=ref<number|null>(null),busy=ref(false),error=ref(''),days=ref(7)
const panelErrors=ref<Row>({})
const canReadTrades=computed(()=>can('system:order:view'))
let sequence=0,alive=true
async function load(){
 const request=++sequence,version=sessionVersion.value;busy.value=true;error.value=''
 try{
 const [overview,series,distribution,meetups]=await Promise.allSettled([api('/admin/statistics/overview'),api('/admin/statistics/trend?days='+days.value),api('/admin/statistics/categories'),canReadTrades.value?api('/admin/trades?type=MEETUP&page=0&size=1'):Promise.resolve(null)])
 if(!alive||request!==sequence||version!==sessionVersion.value)return
 if(overview.status==='rejected')throw overview.reason
 if(!overview.value||typeof overview.value!=='object'||Array.isArray(overview.value))throw new Error('概览数据未完整返回')
 data.value=overview.value;panelErrors.value={}
 trend.value=series.status==='fulfilled'?series.value:{};if(series.status==='rejected')panelErrors.value.trend='趋势暂未同步，请重试'
 categories.value=distribution.status==='fulfilled'?distribution.value:{};if(distribution.status==='rejected')panelErrors.value.categories='分类分布暂未同步，请重试'
 const count=meetups.status==='fulfilled'?meetups.value?.totalElements:null
 meetupCount.value=Number.isSafeInteger(count)&&count>=0?count:null
 if(canReadTrades.value&&meetupCount.value===null)panelErrors.value.meetups='预约数量暂未同步'
 }catch(e){if(alive&&request===sequence&&version===sessionVersion.value){data.value=null;trend.value={};categories.value={};panelErrors.value={};meetupCount.value=null;error.value=(e as Error).message}}
 finally{if(alive&&request===sequence&&version===sessionVersion.value)busy.value=false}
}
const chart=computed(()=>Array.isArray(trend.value.dates)?trend.value.dates.map((day:string,i:number)=>({date:day,users:trend.value.userCounts?.[i]||0,goods:trend.value.goodsCounts?.[i]||0,orders:trend.value.orderCounts?.[i]||0})):[])
const series=[{key:'users',label:'用户',color:'#e4002b'},{key:'goods',label:'商品',color:'#5277bc'},{key:'orders',label:'线上订单',color:'#27867a'}] as const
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
const shortcuts=[{key:'inventory',name:'商品管理',permission:'system:goods:view'},{key:'trades',name:'交易订单',permission:'system:order:view'},{key:'refunds',name:'退款处理',permission:'system:order:view'},{key:'reports',name:'举报处理',permission:'system:report:handle'},{key:'support',name:'助手与客服',permission:'system:config:view'}]
watch(()=>props.revision,load)
watch(sessionVersion,()=>{++sequence;selectedMetric.value='all';data.value=null;trend.value={};categories.value={};panelErrors.value={};meetupCount.value=null;busy.value=false;error.value=''},{flush:'sync'})
onBeforeUnmount(()=>{alive=false;++sequence})
onMounted(load)
</script>
<template>
 <el-alert v-if="error" title="概览加载失败" :description="error" type="error" :closable="false" show-icon><el-button link @click="load">重试</el-button></el-alert>
 <el-skeleton v-if="busy&&!data" :rows="10" animated/>
 <div v-else-if="data" class="dashboard" v-loading="busy">
  <section class="overview-cards">
   <article><div class="metric-label"><span>注册用户</span><span class="metric-icon"><el-icon><User/></el-icon></span></div><strong>{{data.totalUsers}}</strong><small>今日新增 <b>{{data.todayNewUsers}}</b></small><button v-if="can('system:user:view')" type="button" class="metric-open" aria-label="查看注册用户" @click="emit('navigate','users')"></button></article>
   <article><div class="metric-label"><span>全部商品</span><span class="metric-icon"><el-icon><Goods/></el-icon></span></div><strong>{{data.totalGoods}}</strong><small>今日发布 <b>{{data.todayNewGoods}}</b></small><button v-if="can('system:goods:view')" type="button" class="metric-open" aria-label="查看全部商品" @click="emit('navigate','inventory')"></button></article>
   <article><div class="metric-label"><span>线上订单</span><span class="metric-icon"><el-icon><Tickets/></el-icon></span></div><strong>{{data.totalOrders}}</strong><small>今日新增 <b>{{data.todayNewOrders}}</b></small><button v-if="can('system:order:view')" type="button" class="metric-open" aria-label="查看线上订单" @click="emit('navigate','trades')"></button></article>
   <article><div class="metric-label"><span>线下预约</span><span class="metric-icon"><el-icon><Calendar/></el-icon></span></div><strong>{{meetupCount??'—'}}</strong><small>{{!canReadTrades?'需交易查看权限':panelErrors.meetups||'包含全部状态'}}</small><button v-if="can('system:order:view')" type="button" class="metric-open" aria-label="查看线下预约" @click="emit('navigate','reservations')"></button></article>
  </section>
  <nav v-if="shortcuts.some(s=>can(s.permission))" class="overview-shortcuts" aria-label="常用操作"><span>常用操作</span><div class="quick-actions"><el-button v-for="s in shortcuts.filter(s=>can(s.permission))" :key="s.key" @click="emit('navigate',s.key)">{{s.name}}</el-button></div></nav>
  <div class="overview-grid">
   <section class="table-card trend-card">
    <div class="table-toolbar"><h3>新增趋势</h3><el-select v-model="days" aria-label="统计时间范围" style="width:120px" @change="load"><el-option label="近 7 天" :value="7"/><el-option label="近 14 天" :value="14"/></el-select></div>
    <el-alert v-if="panelErrors.trend" :title="panelErrors.trend" type="warning" :closable="false" show-icon><el-button link @click="load">重试</el-button></el-alert>
    <template v-if="chart.length">
     <div class="trend-metrics" role="group" aria-label="选择趋势指标"><button v-for="item in series" :key="item.key" :class="{'is-selected':selectedMetric===item.key,'is-muted':selectedMetric!=='all'&&selectedMetric!==item.key}" :aria-pressed="selectedMetric==='all'||selectedMetric===item.key" :style="{'--series-color':item.color}" @click="selectMetric(item.key)"><i aria-hidden="true"/><span>{{item.label}}</span><b>{{totals[item.key]}}</b></button></div>
     <div class="trend-visual" aria-label="按日期展示新增用户、商品和线上订单数量">
      <div class="trend-axis" aria-hidden="true"><span v-for="(tick,index) in chartTicks" :key="tick" :style="{top:index*25+'%'}">{{tick}}</span></div>
      <div class="trend-scroll" tabindex="0" aria-label="每日新增数量图表，悬停或聚焦日期可查看具体数据">
       <div class="trend-plot" :style="{minWidth:chart.length*34+'px'}">
        <div class="trend-gridlines" aria-hidden="true"><span v-for="tick in chartTicks" :key="tick"/></div>
        <div class="trend-columns">
         <el-tooltip v-for="row in chart" :key="row.date" :content="trendDescription(row)" :trigger="['hover','focus']" placement="top" :show-after="80">
          <div class="trend-column" tabindex="0" :aria-label="trendDescription(row)">
           <div class="trend-bars"><span v-for="item in visibleSeries" :key="item.key" class="trend-bar" :data-series="item.key" :data-value="row[item.key]" :style="{height:Number(row[item.key])/maximum*100+'%',background:item.color}"/></div>
           <span class="trend-date">{{row.date.slice(5)}}</span>
          </div>
         </el-tooltip>
        </div>
       </div>
      </div>
     </div>
     <el-collapse class="trend-details"><el-collapse-item title="查看每日具体数据"><el-table :data="chart"><el-table-column prop="date" label="日期"/><el-table-column prop="users" label="用户"/><el-table-column prop="goods" label="商品"/><el-table-column prop="orders" label="线上订单"/></el-table></el-collapse-item></el-collapse>
    </template>
    <el-empty v-else-if="!busy&&!panelErrors.trend" description="暂无趋势记录" :image-size="64"/>
   </section>
   <section class="table-card category-card">
    <div class="category-heading"><h3>商品分类分布</h3><span v-if="!panelErrors.categories">共 {{categoryTotal}} 件</span></div>
    <el-alert v-if="panelErrors.categories" :title="panelErrors.categories" type="warning" :closable="false" show-icon><el-button link @click="load">重试</el-button></el-alert>
    <div v-else-if="categoryRows.length" class="category-ranking"><div v-for="(row,index) in categoryRows" :key="row.name" class="category-row"><div class="category-row-label"><span>{{row.name}}</span><div><b>{{row.count}}<small>件</small></b><span>{{categoryShare(row.count).toFixed(1)}}%</span></div></div><div class="category-track" aria-hidden="true"><span :class="{'is-leading':index===0}" :style="{width:categoryShare(row.count)+'%'}"/></div></div></div>
    <el-empty v-else description="暂无分类数据" :image-size="70"/>
    <div class="revenue-card"><span>已完成线上交易金额</span><strong>{{amount(data.totalRevenue)}}</strong><small>按已完成线上订单统计</small></div>
   </section>
  </div>
 </div>
</template>
