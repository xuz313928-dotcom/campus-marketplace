<script setup lang="ts">
import { ElDatePicker } from 'element-plus'
import 'element-plus/es/components/date-picker/style/css.mjs'
import {computed,reactive,ref,watch,onBeforeUnmount} from 'vue'
import {ElMessage,ElMessageBox} from 'element-plus'
import {youtubeFilm,youtubeEmbed} from '../../mobile/src/lib/official-film.mjs'
import {Plus,Upload,Picture,VideoPlay,Refresh} from '@element-plus/icons-vue'
import {api,safeUrl,date,sessionVersion,type Row} from './api'
const props=defineProps<{revision:number,canReviewPosts?:boolean,initialSection?:'branding'|'banners'}>(),emit=defineEmits<{changed:[],navigate:[key:string]}>()
const placements=[
 {value:'HOME',label:'首页宣传',note:'集市大图与宣传视频'},
 {value:'SHOWCASE',label:'本期精选',note:'首页横向滚动的精选图组'},
 {value:'FEATURE',label:'专题橱窗',note:'首页可展开的专题图片'},
 {value:'AUTH',label:'登录注册',note:'登录与注册页宣传'},
 {value:'MESSAGES',label:'消息预约',note:'未登录时的消息与预约宣传'},
 {value:'COMMUNITY',label:'校园动态',note:'动态列表顶部横幅'}
]
const placement=ref('HOME'),editorSection=ref('content')
const section=ref(props.initialSection==='banners'?'banners':'branding'),loading=ref(false),busy=ref(false),uploading=ref(''),error=ref(''),loaded=ref(false),banners=ref<Row[]>([]),drawer=ref(false),editing=ref<number|null>(null)
const brand=reactive<Row>({siteName:'',logoUrl:'',faviconUrl:'',version:null}),brandSaved=ref('')
const blank=()=>({title:'',description:'',overline:'',buttonText:'去看看',imageUrl:'',videoUrl:'',linkUrl:'/pages/home/index',textTone:'LIGHT',sortOrder:0,status:'ENABLED',startTime:null,endTime:null,placement:placement.value,motionEnabled:true,desktopEditorial:false,desktopImageUrl:''})
const form=reactive<Row>(blank()),formError=ref('')
const visibleBanners=computed(()=>banners.value.filter(row=>(row.placement||'HOME')===placement.value))
const placementNote=computed(()=>placements.find(item=>item.value===placement.value)?.note||'')
const previewImage=computed(()=>safeUrl(form.placement==='HOME'&&form.desktopEditorial&&form.desktopImageUrl?form.desktopImageUrl:form.imageUrl))
const dirty=computed(()=>JSON.stringify(brand)!==brandSaved.value),locked=computed(()=>busy.value||!!uploading.value)
let alive=true,sequence=0
const current=(v:number,s?:number)=>alive&&v===sessionVersion.value&&(s===undefined||s===sequence)
async function load(){const v=sessionVersion.value,s=++sequence;loading.value=true;error.value='';try{const data=await api('/admin/presentation');if(!current(v,s))return;if(!loaded.value||!dirty.value){Object.assign(brand,data.branding);brandSaved.value=JSON.stringify(brand)}banners.value=data.banners;loaded.value=true}catch(e){if(current(v,s))error.value=(e as Error).message}finally{if(current(v,s))loading.value=false}}
watch(sessionVersion,()=>{sequence++;busy.value=false;uploading.value='';formError.value='';loaded.value=false;drawer.value=false;banners.value=[];Object.assign(brand,{siteName:'',logoUrl:'',faviconUrl:'',version:null});brandSaved.value=JSON.stringify(brand);void load()},{immediate:true,flush:'sync'})
watch(()=>props.revision,()=>{if(!locked.value&&!dirty.value)void load()})
onBeforeUnmount(()=>{alive=false;sequence++})
async function saveBrand(){if(locked.value||!loaded.value||!brand.siteName.trim()||!brand.logoUrl||!brand.faviconUrl)return;const v=sessionVersion.value;busy.value=true;error.value='';try{const value=await api('/admin/presentation/branding','PUT',{...brand,siteName:brand.siteName.trim()});if(!current(v))return;Object.assign(brand,value);brandSaved.value=JSON.stringify(brand);ElMessage.success('品牌已保存，前台刷新或重新进入后生效');emit('changed')}catch(e){if(current(v))error.value=(e as Error).message}finally{if(current(v))busy.value=false}}
async function upload(event:Event,field:string,kind:'brand'|'banner'){
 const input=event.target as HTMLInputElement,file=input.files?.[0];input.value='';if(!file||locked.value)return;
 const video=field==='videoUrl';if(video?file.type!=='video/mp4':!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)){ElMessage.error(video?'请选择 MP4 视频':'请选择 PNG、JPG、WebP 或 GIF 图片');return}
 if(file.size>(video?50:5)*1024*1024){ElMessage.error(video?'视频不能超过 50MB':'图片不能超过 5MB');return}
 const v=sessionVersion.value;uploading.value=field;const data=new FormData();data.append('file',file);
 try{const result=await api('/admin/presentation/upload','POST',data);if(!current(v))return;(kind==='brand'?brand:form)[field]=result.url;ElMessage.success('上传完成，保存后发布')}catch(e){if(current(v))ElMessage.error((e as Error).message)}finally{if(current(v))uploading.value=''}
}
function edit(value?:Row){if(locked.value||!loaded.value)return;editorSection.value='content';editing.value=value?.id??null;Object.assign(form,blank(),value||{});form.placement=form.placement||'HOME';form.motionEnabled=form.motionEnabled!==false;form.desktopEditorial=form.desktopEditorial===true;formError.value='';drawer.value=true}
async function saveBanner(){if(locked.value)return;formError.value='';if(!form.title.trim()||!form.imageUrl){formError.value='请填写标题并上传封面图片';editorSection.value='content';return}const v=sessionVersion.value;busy.value=true;try{const payload={...form,videoUrl:['FEATURE','SHOWCASE'].includes(form.placement)?'':form.videoUrl,startTime:form.startTime||null,endTime:form.endTime||null};await api('/admin/presentation/banners'+(editing.value?'/'+editing.value:''),editing.value?'PUT':'POST',payload);if(!current(v))return;drawer.value=false;ElMessage.success('宣传已保存，前台刷新或重新进入后生效');await load()}catch(e){if(current(v))formError.value=(e as Error).message}finally{if(current(v))busy.value=false}}
async function remove(row:Row){if(locked.value)return;const v=sessionVersion.value;try{await ElMessageBox.confirm('此轮播将从前台移除，原素材文件会保留。','移除宣传轮播',{confirmButtonText:'移除',cancelButtonText:'取消',type:'warning'})}catch{return}if(!current(v))return;busy.value=true;try{await api('/admin/presentation/banners/'+row.id,'DELETE');if(current(v)){if(editing.value===row.id)drawer.value=false;await load()}}catch(e){if(current(v))ElMessage.error((e as Error).message)}finally{if(current(v))busy.value=false}}
function removeEditing(){const row=banners.value.find(row=>row.id===editing.value);if(row)void remove(row)}
function state(row:Row){if(row.status==='DISABLED')return '已停用';const now=Date.now();if(row.startTime&&Date.parse(row.startTime)>now)return '未开始';if(row.endTime&&Date.parse(row.endTime)<now)return '已结束';return '展示中'}
</script>
<template>
 <section class="presentation-panel" v-loading="loading">
  <el-alert v-if="error" :title="error" type="error" :closable="false"><el-button link @click="load">重新读取</el-button></el-alert>
  <div v-if="section==='branding'" class="brand-editor">
   <el-form label-position="top" :disabled="locked||!loaded" class="brand-form">
    <el-form-item label="网站名称"><el-input v-model="brand.siteName" maxlength="40" placeholder="浏览器标题与网站名称"/></el-form-item>
    <el-form-item label="网站 Logo"><div class="brand-upload-line"><img v-if="brand.logoUrl" :src="safeUrl(brand.logoUrl)" alt="网站 Logo 预览"/><label class="upload-control"><el-icon><Upload/></el-icon>{{uploading==='logoUrl'?'上传中…':'上传 Logo'}}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" :disabled="locked||!loaded" @change="upload($event,'logoUrl','brand')"/></label></div><el-input v-model="brand.logoUrl" aria-label="网站 Logo 地址" placeholder="上传或填写图片地址"/></el-form-item>
    <el-form-item label="浏览器标签图标（Favicon）"><div class="brand-upload-line"><img v-if="brand.faviconUrl" :src="safeUrl(brand.faviconUrl)" class="favicon-preview" alt="浏览器标签图标预览"/><label class="upload-control"><el-icon><Upload/></el-icon>{{uploading==='faviconUrl'?'上传中…':'上传标签图标'}}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" :disabled="locked||!loaded" @change="upload($event,'faviconUrl','brand')"/></label></div><el-input v-model="brand.faviconUrl" aria-label="浏览器图标地址" placeholder="建议使用正方形 PNG"/></el-form-item>
    <div class="brand-save"><el-button type="primary" :loading="busy" :disabled="locked||!dirty||!loaded" @click="saveBrand">保存品牌</el-button><span>图片建议不超过 5MB；透明 PNG 适合 Logo。</span></div>
   </el-form>
   <div class="brand-preview"><span class="preview-label">前台预览</span><div class="browser-tab"><img v-if="brand.faviconUrl" :src="safeUrl(brand.faviconUrl)" alt=""/><span>{{brand.siteName||'网站名称'}}</span><span>×</span></div><div class="header-preview"><img v-if="brand.logoUrl" :src="safeUrl(brand.logoUrl)" alt=""/><strong>{{brand.siteName||'网站名称'}}</strong></div></div>
  </div>
  <div v-else>
   <div class="campaign-positions" role="group" aria-label="宣传展示位置">
    <button v-for="item in placements" :key="item.value" type="button" :aria-pressed="placement===item.value" @click="placement=item.value">{{item.label}}</button>
   </div>
   <div class="campaign-actions">
    <span>{{placementNote}} · {{visibleBanners.length}} 条</span>
    <el-button type="primary" :icon="Plus" :disabled="locked||!loaded" @click="edit()">新增宣传</el-button>
   </div>
   <div v-if="!visibleBanners.length" class="campaign-cards"><el-empty description="该位置暂无宣传内容" :image-size="64"/></div><div v-else class="campaign-cards"><article v-for="row in visibleBanners" :key="row.id" class="campaign-card"><img :src="safeUrl(row.desktopImageUrl||row.imageUrl)" alt="宣传封面"/><div><h3>{{row.title}}</h3><p>{{state(row)}} · 顺序 {{row.sortOrder ?? 0}}</p><p>{{row.startTime?date(row.startTime):'立即展示'}} · {{row.endTime?'至 '+date(row.endTime):'长期有效'}}</p><el-button :disabled="locked" @click="edit(row)">编辑宣传</el-button></div></article></div>
   <el-table class="record-responsive-table" :data="visibleBanners" row-key="id" empty-text="该位置还没有宣传内容，点击新增上传图片或视频">
    <el-table-column label="宣传内容" min-width="240"><template #default="{row}"><div class="banner-row"><img :src="safeUrl(row.desktopImageUrl||row.imageUrl)" alt="宣传封面"/><div><strong>{{row.title}}</strong><small>{{row.videoUrl?'视频':'图片'}} · 顺序 {{row.sortOrder ?? 0}} · {{row.motionEnabled===false?'静态展示':'动效开启'}}</small></div></div></template></el-table-column>
    <el-table-column label="状态" width="100"><template #default="{row}"><el-tag :type="state(row)==='展示中'?'success':'info'" effect="plain">{{state(row)}}</el-tag></template></el-table-column>
    <el-table-column label="展示时间" min-width="160"><template #default="{row}"><div>{{row.startTime?date(row.startTime):'立即展示'}}</div><small>{{row.endTime?'至 '+date(row.endTime):'长期有效'}}</small></template></el-table-column>
    <el-table-column label="操作" width="122"><template #default="{row}"><el-button link type="primary" :disabled="locked" @click="edit(row)">编辑</el-button><el-button link type="danger" :disabled="locked" @click="remove(row)">移除</el-button></template></el-table-column>
   </el-table>
   <div v-if="placement==='HOME'" class="home-links">
    <span>首页其他内容</span>
    <el-button v-if="canReviewPosts" text @click="emit('navigate','community')">校园视频审核</el-button>
    <el-button text @click="emit('navigate','presentation')">页头与页脚品牌</el-button>
   </div>
  </div>
  <el-drawer v-model="drawer" :title="editing?'编辑宣传':'新增宣传'" size="min(720px, 100vw)" :close-on-click-modal="!locked" :close-on-press-escape="!locked" :show-close="!locked">
   <el-alert v-if="formError" :title="formError" type="error" :closable="false"/>
   <el-form label-position="top" :disabled="locked" class="banner-form">
    <el-tabs v-model="editorSection" aria-label="宣传编辑分类"><el-tab-pane label="内容素材" name="content">
    <el-form-item label="展示位置"><el-select v-model="form.placement" aria-label="展示位置"><el-option v-for="item in placements" :key="item.value" :label="item.label" :value="item.value"/></el-select></el-form-item>
    <el-form-item label="宣传标题"><el-input v-model="form.title" type="textarea" :rows="2" maxlength="100" show-word-limit placeholder="例如：让闲置，再上场；支持换行"/></el-form-item>
    <div class="campaign-upload"><div :class="['banner-preview',form.placement==='HOME'&&form.desktopEditorial&&'is-editorial','tone-'+form.textTone]"><iframe v-if="youtubeFilm(form.videoUrl)" :src="youtubeEmbed(form.videoUrl)" title="官方影片预览" allow="encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen/><video v-else-if="form.videoUrl" :src="safeUrl(form.videoUrl)" :poster="previewImage" muted controls/><img v-else-if="form.imageUrl" :src="previewImage" alt="宣传图片预览"/><span v-else>上传宣传图片或视频</span><div v-if="form.textTone!=='NONE'||(form.placement==='HOME'&&form.desktopEditorial)" class="preview-copy"><small v-if="form.overline">{{form.overline}}</small><strong>{{form.title}}</strong><p v-if="form.description">{{form.description}}</p><span v-if="form.linkUrl">{{form.buttonText||'去看看'}} →</span></div></div><div class="upload-actions"><label class="upload-control"><el-icon><Picture/></el-icon>{{uploading==='imageUrl'?'上传中…':'上传图片 / 视频封面'}}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" :disabled="locked" @change="upload($event,'imageUrl','banner')"/></label><label v-if="!['FEATURE','SHOWCASE'].includes(form.placement)" class="upload-control"><el-icon><VideoPlay/></el-icon>{{uploading==='videoUrl'?'上传中…':'上传 MP4 视频'}}<input type="file" accept="video/mp4" :disabled="locked" @change="upload($event,'videoUrl','banner')"/></label><el-button v-if="form.videoUrl" link type="danger" @click="form.videoUrl=''">移除视频</el-button></div></div>
    <el-form-item label="图片 / 封面地址"><el-input v-model="form.imageUrl" placeholder="首页宽幅建议 1920 × 900；专题橱窗建议 1200 × 800"/></el-form-item><el-form-item v-if="!['FEATURE','SHOWCASE'].includes(form.placement)" label="视频地址（MP4 / 官方 YouTube 链接）"><el-input v-model="form.videoUrl" clearable placeholder="首页请上传 MP4；YouTube 链接用于参考预览"/></el-form-item>
    <el-form-item label="点击跳转"><el-input v-model="form.linkUrl" placeholder="/pages/search/index?keyword=耳机"/><small>填写站内页面地址，留空则不跳转。</small></el-form-item>
    </el-tab-pane><el-tab-pane label="展示样式" name="appearance">
    <template v-if="form.placement==='HOME'"><el-form-item label="网页首页版式"><el-switch v-model="form.desktopEditorial" active-text="图文分栏" inactive-text="整幅图片 / 视频"/><small>图文分栏仅用于网页首页图片；视频使用整幅展示，H5 保留封面与文字呈现设置。</small></el-form-item><el-form-item v-if="form.desktopEditorial" label="网页宣传图片（可选）"><el-input v-model="form.desktopImageUrl" clearable placeholder="留空则沿用上方图片"/><label class="upload-control"><el-icon><Picture/></el-icon>{{uploading==='desktopImageUrl'?'上传中…':'上传网页图片'}}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" :disabled="locked" @change="upload($event,'desktopImageUrl','banner')"/></label></el-form-item></template>
    <el-form-item label="文字呈现"><el-radio-group v-model="form.textTone"><el-radio-button value="NONE">海报自带文字</el-radio-button><el-radio-button value="LIGHT">白字覆盖</el-radio-button><el-radio-button value="DARK">黑字覆盖</el-radio-button></el-radio-group></el-form-item>
    <template v-if="form.textTone!=='NONE'||(form.placement==='HOME'&&form.desktopEditorial)"><div class="form-two"><el-form-item label="顶部短标（可选）"><el-input v-model="form.overline" maxlength="30"/></el-form-item><el-form-item label="按钮文字"><el-input v-model="form.buttonText" maxlength="20"/></el-form-item></div><el-form-item label="宣传文案（可选）"><el-input v-model="form.description" type="textarea" maxlength="200" :rows="2"/></el-form-item></template>
    <el-form-item label="动效与视频播放"><el-switch v-model="form.motionEnabled" active-text="开启" inactive-text="关闭"/><small>关闭后仅显示静态封面，首页也停止自动轮播；访客仍可手动切换。</small></el-form-item>    </el-tab-pane><el-tab-pane label="发布安排" name="schedule">

    <div class="form-two"><el-form-item label="展示顺序"><el-input-number v-model="form.sortOrder" :min="0" :max="9999"/></el-form-item><el-form-item label="启用状态"><el-switch v-model="form.status" active-value="ENABLED" inactive-value="DISABLED" active-text="启用" inactive-text="停用"/></el-form-item></div>
    <div class="form-two"><el-form-item label="开始展示（可选）"><el-date-picker v-model="form.startTime" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" placeholder="立即展示"/></el-form-item><el-form-item label="结束展示（可选）"><el-date-picker v-model="form.endTime" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" placeholder="长期有效"/></el-form-item></div>
    </el-tab-pane></el-tabs>
   </el-form>
   <template #footer><el-button v-if="editing" type="danger" plain :disabled="locked" @click="removeEditing">移除宣传</el-button><el-button :disabled="locked" @click="drawer=false">取消</el-button><el-button type="primary" :loading="busy" :disabled="locked" @click="saveBanner">保存宣传</el-button></template>
  </el-drawer>
 </section>
</template>
<style scoped>
.banner-form .upload-control{font-size:14px;min-height:44px}.banner-form small{font-size:13px;line-height:1.8}.campaign-toolbar{gap:16px}.campaign-toolbar>span{line-height:1.8}.campaign-toolbar>.el-button{flex-shrink:0}@media(max-width:650px){.brand-editor{display:flex;flex-direction:column!important;gap:24px!important}.brand-preview{width:100%}.brand-save{align-items:flex-start;flex-direction:column}.upload-actions{flex-wrap:wrap}.form-two{grid-template-columns:1fr!important;gap:0!important}.campaign-toolbar{align-items:flex-start;flex-direction:column}.campaign-toolbar>.el-button{align-self:flex-end}}

.campaign-cards{display:none}@media(max-width:960px){.campaign-cards{display:grid;gap:18px}.campaign-card{border:1px solid var(--brand-line);border-radius:12px;overflow:hidden;background:var(--brand-paper)}.campaign-card>img{width:100%;aspect-ratio:16/9;object-fit:cover}.campaign-card>div{padding:18px}.campaign-card h3{margin:0;font-size:17px;overflow-wrap:anywhere}.campaign-card p{font-size:14px;color:var(--brand-muted);line-height:1.6}.campaign-card .el-button{min-height:44px}.placement-filter .el-form-item{margin:0}.campaign-toolbar{align-items:flex-start;flex-direction:column;gap:14px}}

.campaign-positions,.campaign-actions,.home-links{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.campaign-positions button{padding:10px 16px;border:0;border-radius:7px;background:transparent;font-weight:500;color:var(--brand-muted)}
.campaign-positions button:hover{background:var(--brand-fill)}
.campaign-positions button[aria-pressed=true]{color:var(--brand-accent);background:#fff0f2;font-weight:650}
.campaign-actions,.home-links{color:var(--brand-muted);font-size:14px}
.campaign-actions{justify-content:space-between;gap:12px;margin:22px 0 16px;padding-top:18px;border-top:1px solid var(--admin-line)}
.home-links{margin-top:20px}.home-links span{margin-right:10px}.home-links .el-button{margin:0}

.placement-tabs{display:flex;flex-wrap:wrap;gap:12px;padding-top:16px}.placement-tabs button{flex:1;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:14px 16px;background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:4px;cursor:pointer;color:var(--brand-muted);text-align:left}.placement-tabs button.selected{border-color:var(--brand-accent);background:var(--brand-fill);color:var(--brand-accent-ink)}.placement-tabs strong{font-size:13px;font-weight:500}.placement-tabs span{font-size:12px}.campaign-toolbar>span>small{display:block;margin-top:6px}.banner-preview{position:relative}.banner-preview .preview-copy{position:absolute;inset:0;padding:22px;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;white-space:pre-line;text-align:left;pointer-events:none;color:var(--brand-paper);background:linear-gradient(90deg,rgba(var(--brand-ink-rgb), 0.333),transparent)}.preview-copy strong{font-size:24px;line-height:1.4;font-weight:500}.preview-copy small{color:inherit;font-size:11px}.preview-copy p{font-size:12px;margin:6px 0}.preview-copy>span{font-size:12px;margin-top:6px}.banner-preview.tone-DARK .preview-copy{color:var(--brand-ink);background:linear-gradient(90deg,rgba(255, 255, 255, 0.6),transparent)}.banner-preview.is-editorial .preview-copy{right:58%;background:var(--brand-fill);color:var(--brand-ink);padding:16px}.banner-preview.is-editorial .preview-copy strong{font-size:20px}.banner-preview.is-editorial img{position:absolute;right:0;width:58%}.banner-form .upload-control{margin-top:8px}.placement-tabs button:focus-visible{outline:2px solid var(--brand-accent);outline-offset:3px}

.presentation-panel{background:var(--brand-paper);border:1px solid var(--brand-line);border-radius:12px;padding:18px 24px 28px}.brand-editor{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:60px;padding:20px 0}.brand-form{max-width:560px}.brand-upload-line{display:flex;align-items:center;gap:20px;width:100%;margin-bottom:12px}.brand-upload-line>img{width:68px;height:68px;object-fit:contain;background:var(--brand-canvas);border:1px solid var(--brand-line);padding:8px;border-radius:8px}.brand-upload-line>.favicon-preview{width:40px;height:40px}.upload-control{display:inline-flex;align-items:center;gap:7px;padding:9px 13px;border:1px solid var(--brand-line);border-radius:5px;font-size:12px;line-height:20px;cursor:pointer;color:var(--brand-muted);position:relative;overflow:hidden}.upload-control:hover{color:var(--brand-accent-ink);border-color:var(--brand-accent)}.upload-control input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%}.upload-control:focus-within{outline:2px solid var(--brand-accent);outline-offset:2px}.brand-save{display:flex;align-items:center;gap:14px}.brand-save span,small{font-size:12px;color:var(--brand-muted);line-height:1.6}.brand-preview{padding:20px;background:var(--brand-canvas);border-radius:8px;align-self:start}.preview-label{font-size:12px;color:var(--brand-muted)}.browser-tab{display:flex;align-items:center;gap:8px;background:white;margin:18px 0 0;border-radius:8px 8px 0 0;padding:12px;font-size:12px}.browser-tab>img{width:17px;height:17px;object-fit:contain}.browser-tab>span:last-child{margin-left:auto;color:var(--brand-muted)}.header-preview{display:flex;align-items:center;gap:10px;padding:28px 12px;background:white;border-top:1px solid var(--brand-line)}.header-preview>img{width:38px;height:38px;object-fit:contain}.header-preview strong{font-size:20px;color:var(--brand-ink)}.campaign-toolbar{display:flex;align-items:center;justify-content:space-between;padding:14px 0 24px;font-size:13px;color:var(--brand-muted)}.banner-row{display:flex;gap:16px;align-items:center;padding:8px 0}.banner-row img{width:150px;height:54px;object-fit:cover;background:var(--brand-fill);border-radius:3px}.banner-row strong{font-size:13px;font-weight:500;color:var(--brand-ink)}.banner-row small{display:block;margin-top:5px}.banner-form{padding-top:16px}.form-two{display:grid;grid-template-columns:1fr 1fr;gap:20px}.form-two .el-date-editor{width:100%}.banner-preview{height:180px;display:flex;align-items:center;justify-content:center;background:var(--brand-fill);border-radius:4px;overflow:hidden;color:var(--brand-muted);font-size:13px}.banner-preview img,.banner-preview video,.banner-preview iframe{border:0;width:100%;height:100%;object-fit:cover}.upload-actions{display:flex;gap:8px;align-items:center;padding:12px 0 22px}.banner-form small{width:100%;margin-top:5px}@media(max-width:1200px){.brand-editor{grid-template-columns:minmax(0,1fr) 280px;gap:30px}}
.brand-editor>*{min-width:0}.brand-form{width:100%}.brand-preview{max-width:100%}.browser-tab>span,.header-preview strong{min-width:0;overflow-wrap:anywhere}
@media(max-width:960px){.presentation-panel{padding:16px}.brand-editor{grid-template-columns:minmax(0,1fr);gap:24px}.brand-preview{width:100%}.brand-upload-line{flex-wrap:wrap;gap:12px}.brand-save{flex-wrap:wrap;gap:12px}.brand-save span{font-size:13px}.form-two{grid-template-columns:minmax(0,1fr);gap:0}.campaign-toolbar{flex-wrap:wrap;gap:12px}.upload-control{font-size:14px;min-height:40px}.upload-actions{flex-wrap:wrap}.placement-tabs button{flex-basis:calc(50% - 12px)}}
@media(max-width:480px){.banner-row{align-items:flex-start;flex-direction:column}.banner-row img{width:100%;max-width:180px}.banner-preview{height:160px}}
</style>
