import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ref, computed, watch, nextTick, reactive, effectScope } from 'vue';
import { parse } from 'vue/compiler-sfc';
import { flattenCategories, listingError, listingIssue } from '../src/lib/form-validation.mjs';

import { createSessionRequest } from '../src/lib/session-request.mjs';
import { availableTags, selectedTagIds } from '../src/lib/catalog-tags.mjs';
const source=parse(readFileSync(new URL('../src/pages/publish/index.vue',import.meta.url),'utf8')).descriptor.scriptSetup.content.replace(/^import .*;$/gm,'');
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function page(overrides={}){
  const auth=reactive({user:{id:'seller-a'},accessToken:'token-a'}), routes=[],notices=[],hooks={},scope=effectScope();
  const dependencies={ref,computed,watch,nextTick,onLoad:fn=>hooks.load=fn,onShow:fn=>hooks.show=fn,onHide:fn=>hooks.hide=fn,onUnload:fn=>hooks.unload=fn,auth,request:async()=>[],uploadImages:async()=>[],media:x=>x,notify:value=>notices.push(value),go:value=>routes.push(value),flattenCategories,listingError,listingIssue,availableTags,selectedTagIds,uni:{pageScrollTo(){},previewImage(){},showActionSheet(options){options.success({tapIndex:1});}},...overrides};
dependencies.loadCategoryTree=()=>dependencies.request('/categories/tree');
  const result=scope.run(()=>new Function(...Object.keys(dependencies),source+';return {editingId,loadEdit,editError,title,description,price,images,categories,categoryId,condition,conditionOptions,busy,uploading,error,categoryError,categoriesLoading,choose,submit,loadCategories,tags,tagIds,loadTags,tagsError,tagsLoading,setCover,movePhoto,removePhoto,photoActions,invalidField,clearFieldError,focusedField,keyboardHeight,finishEditing,keyboardChanged,editDescription,focusInput,uncertainPublish,confirmRetryPublish,publishedId,checkPublications};')(...Object.values(dependencies)));
  return {...result,auth,routes,notices,load:opts=>hooks.load?.(opts),show:()=>hooks.show?.(),hide:()=>hooks.hide?.(),unload:()=>hooks.unload?.(),close:()=>{hooks.unload?.();scope.stop();}};
}
function fill(p){p.title.value='九成新高等数学教材';p.description.value='内页有少量笔记，支持校园当面验货。';p.price.value='12.50';p.images.value=['/uploads/goods/a.jpg'];p.categories.value=[{id:'5',name:'教材'}];p.categoryId.value='5';p.condition.value='LIGHTLY_USED';}

test('发布页换账号清空旧草稿，令牌刷新保留同账号草稿',()=>{
  const p=page();try{fill(p);p.auth.accessToken='refreshed-a';assert.equal(p.title.value,'九成新高等数学教材');assert.equal(p.condition.value,'LIGHTLY_USED');p.auth.user={id:'seller-b'};assert.equal(p.title.value,'');assert.deepEqual(p.images.value,[]);assert.equal(p.categoryId.value,'');assert.equal(p.condition.value,'');assert.deepEqual(p.categories.value,[]);}finally{p.close();}
});
test('旧账号图片上传晚到时不写入新草稿，也不解除新上传状态',async()=>{
  const old=deferred(),next=deferred();let calls=0;
  const p=page({uploadImages:async(category,count,details,options)=>{const values=await (++calls===1?old.promise:next.promise);values.forEach((url,index)=>options.onUploaded(url,index+1));return values;}});
  try{const first=p.choose();await new Promise(setImmediate);assert.equal(p.uploading.value,true);p.auth.user={id:'seller-b'};const second=p.choose();await new Promise(setImmediate);old.resolve(['/old.jpg']);await first;assert.deepEqual(p.images.value,[]);assert.equal(p.uploading.value,true);next.resolve(['/new.jpg']);await second;assert.deepEqual(p.images.value,['/new.jpg']);assert.equal(p.uploading.value,false);}finally{p.close();}
});
test('发布请求完成前切换账号，不清空新账号草稿、不跳转旧商品',async()=>{
  const pending=deferred(),requests=[];const p=page({request:(...args)=>{requests.push(args);return pending.promise;}});
  try{fill(p);const sending=p.submit();assert.equal(requests[0][0],'/goods');assert.equal(requests[0][2].price,12.5);p.auth.user={id:'seller-b'};p.title.value='新账号的未完成草稿';pending.resolve('41');await sending;assert.equal(p.title.value,'新账号的未完成草稿');assert.deepEqual(p.routes,[]);assert.deepEqual(p.notices,[]);assert.equal(p.busy.value,false);}finally{p.close();}
});
test('旧账号分类加载失败不会覆盖新账号分类结果',async()=>{
  const old=deferred(),next=deferred();let calls=0;const p=page({request:()=>++calls===1?old.promise:next.promise});
  try{const first=p.loadCategories();p.auth.user={id:'seller-b'};const second=p.loadCategories();old.reject(new Error('旧请求失败'));await first;assert.equal(p.categoryError.value,'');assert.equal(p.categoriesLoading.value,true);next.resolve([{id:'8',name:'数码'}]);await second;assert.deepEqual(p.categories.value,[{id:'8',name:'数码'}]);assert.equal(p.categoriesLoading.value,false);}finally{p.close();}
});
test('退出登录立即清空发布页内容，并阻止上传与提交',async()=>{
  let calls=0;const p=page({request:async()=>{calls++;},uploadImages:async()=>{calls++;return [];}});
  try{fill(p);p.auth.accessToken='';assert.equal(p.title.value,'');await p.choose();await p.submit();await p.loadCategories();assert.equal(calls,0);}finally{p.close();}
});
test('发布请求包含已选启用标签，重复与停用标签不提交',async()=>{
  const calls=[];const p=page({request:async(...args)=>{calls.push(args);return 41;}});
  try{fill(p);p.tags.value=[{id:1,name:'教材',enabled:true},{id:2,name:'旧标签',enabled:false}];p.tagIds.value=[1,'1',2,999];await p.submit();assert.deepEqual(calls[0][2].tagIds,[1]);assert.deepEqual(p.notices,['发布成功，已上架']);assert.deepEqual(p.routes,['/pages/goods/detail?id=41']);}finally{p.close();}
});
test('后台停用标签后刷新选项移除草稿中的失效标签',async()=>{
  const p=page({request:async()=>[{id:1,name:'有效'},{id:2,name:'停用',enabled:false}]});
  try{p.tagIds.value=[1,2];await p.loadTags();assert.deepEqual(p.tagIds.value,[1]);assert.equal(p.notices.length,1);p.auth.accessToken='';assert.deepEqual(p.tagIds.value,[]);}finally{p.close();}
});
test('旧账号标签响应不能覆盖新账号草稿',async()=>{
  const old=deferred();const p=page({request:()=>old.promise});
  try{const loading=p.loadTags();p.auth.user={id:'seller-b'};old.resolve([{id:1,name:'旧标签'}]);await loading;assert.deepEqual(p.tags.value,[]);}finally{p.close();}
});

test('实际发布表单遇到续期断网保留草稿，恢复后只发布一件商品', async () => {
  let p, version = 1, offline = true, created = 0;
  const request = createSessionRequest({
    getSession: () => ({ version, accessToken: p.auth.accessToken, refreshToken: 'refresh' }),
    clearSession: () => { version++; p.auth.accessToken = ''; },
    saveRefreshedAuth: data => { p.auth.accessToken = data.accessToken; },
    transport: async (path, method, data, token) => {
      if (path === '/auth/refresh') {
        if (offline) throw new Error('网络连接失败');
        return { statusCode: 200, data: { code: 200, data: { accessToken: 'renewed' } } };
      }
      if (token === 'token-a') return { statusCode: 401, data: { code: 401 } };
      created++;
      return { statusCode: 200, data: { code: 200, data: 42 } };
    },
  });
  p = page({ request });
  try {
    fill(p);
    await p.submit();
    assert.equal(p.title.value, '九成新高等数学教材');
    assert.equal(p.images.value.length, 1);
    assert.equal(p.auth.accessToken, 'token-a');
    assert.match(p.error.value, /网络/);
    assert.equal(p.busy.value, false);
    assert.equal(created, 0);
    assert.deepEqual(p.routes, []);
    offline = false;
    await p.submit();
    assert.equal(created, 1);
    assert.equal(p.title.value, '');
    assert.deepEqual(p.routes, ['/pages/goods/detail?id=42']);
  } finally { p.close(); }
});
test('发布页初始成色为空，必须明确选择且不能提交未知枚举',async()=>{
  const calls=[];const p=page({request:async(...args)=>{calls.push(args);return 41;}});
  try{
    assert.equal(p.condition.value,'');assert.equal(p.description.value,'');assert.deepEqual(p.images.value,[]);
    fill(p);const original=p.description.value;
    for(const value of ['', 'NEW', 'LIKE_NEW ']){p.condition.value=value;await p.submit();assert.match(p.error.value,/选择商品成色/);assert.equal(calls.length,0);assert.equal(p.description.value,original);}
  }finally{p.close();}
});

test('选择成色只发送卖家实际输入，保留多行介绍与图片顺序',async()=>{
  const calls=[];const p=page({request:async(...args)=>{calls.push(args);return 41;}});
  try{
    fill(p);p.condition.value='WELL_USED';
    const description='用了两年，每周使用。\n外壳有划痕，按钮正常。\n只附电源线，无包装。';
    const images=['/uploads/goods/front.jpg','/uploads/goods/scratch.jpg'];
    p.description.value=description;p.images.value=[...images];
    await p.submit();
    assert.equal(calls.length,1);assert.equal(calls[0][2].condition,'WELL_USED');assert.equal(calls[0][2].description,description);assert.deepEqual(calls[0][2].images,images);
    assert.equal(p.condition.value,'');assert.equal(p.description.value,'');assert.deepEqual(p.images.value,[]);
  }finally{p.close();}
});

test('请求失败保留卖家选择的成色和描述，不自动替换为默认事实',async()=>{
  const p=page({request:async()=>{throw new Error('网络连接失败');}});
  try{
    fill(p);p.condition.value='HEAVILY_USED';const description=p.description.value;
    await p.submit();assert.equal(p.condition.value,'HEAVILY_USED');assert.equal(p.description.value,description);assert.match(p.error.value,/网络/);assert.equal(p.busy.value,false);
  }finally{p.close();}
});
test('普通发布页返回卸载后，晚到提交不抢路由且上传不回写草稿',async()=>{
  for(const operation of ['submit','upload']){
    const wait=deferred();
    const p=page({request:()=>wait.promise,uploadImages:()=>wait.promise});
    try{
      fill(p);const originalTitle=p.title.value,originalImages=[...p.images.value];
      const work=operation==='submit'?p.submit():p.choose();
      assert.equal(operation==='submit'?p.busy.value:p.uploading.value,true);
      p.unload();
      wait.resolve(operation==='submit'?'53':['/uploads/goods/late.jpg']);await work;
      assert.deepEqual(p.routes,[]);assert.deepEqual(p.notices,[]);
      assert.equal(p.title.value,originalTitle);assert.deepEqual(p.images.value,originalImages);
      assert.equal(p.busy.value,false);assert.equal(p.uploading.value,false);assert.equal(p.error.value,'');
    }finally{p.close();}
  }
});
 test('封面和顺序变化写入真实发布请求，上传期间不可调整',async()=>{
  const calls=[];const p=page({request:async(...args)=>{calls.push(args);return 12;}});
  try{fill(p);p.images.value=['/uploads/goods/a.jpg','/uploads/goods/b.jpg','/uploads/goods/c.jpg'];p.setCover(2);assert.deepEqual(p.images.value,['/uploads/goods/c.jpg','/uploads/goods/a.jpg','/uploads/goods/b.jpg']);p.movePhoto(2,-1);assert.equal(p.images.value[1],'/uploads/goods/b.jpg');p.uploading.value=true;p.setCover(1);assert.equal(p.images.value[0],'/uploads/goods/c.jpg');p.uploading.value=false;await p.submit();assert.deepEqual(calls[0][2].images,['/uploads/goods/c.jpg','/uploads/goods/b.jpg','/uploads/goods/a.jpg']);}finally{p.close();}
 });
 test('多图上传中途失败时已成功照片仍保留，不显示发布成功',async()=>{
  const p=page({uploadImages:async(category,count,details,options)=>{options.onUploaded('/uploads/goods/ok.jpg',1);throw new Error('第二张上传失败');}});
  try{await p.choose();assert.deepEqual(p.images.value,['/uploads/goods/ok.jpg']);assert.equal(p.uploading.value,false);assert.equal(p.error.value,'第二张上传失败');assert.equal(p.routes.length,0);}finally{p.close();}
 });

test('提交失败定位到对应字段，改正时清除该字段错误且保留其余草稿',async()=>{
  const scrolls=[],calls=[];
  const p=page({request:async(...args)=>calls.push(args),uni:{pageScrollTo:options=>scrolls.push(options),hideKeyboard(){}}});
  try{fill(p);p.price.value='12.345';await p.submit();await nextTick();assert.equal(calls.length,0);assert.equal(p.invalidField.value,'price');assert.equal(scrolls.at(-1).selector,'#publish-price');assert.equal(p.title.value,'九成新高等数学教材');p.price.value='12.50';p.clearFieldError('price');assert.equal(p.error.value,'');assert.equal(p.invalidField.value,'');}finally{p.close();}
});
test('照片操作菜单按照片身份调整封面，旧账号菜单不写新草稿',async()=>{
  let choose;const menus=[];
  const p=page({uni:{pageScrollTo(){},hideKeyboard(){},showActionSheet:options=>{menus.push(options.itemList);choose=options.success;}}});
  try{
    fill(p);p.images.value=['/a.jpg','/b.jpg','/c.jpg'];const work=p.photoActions(2);p.movePhoto(2,-1);choose({tapIndex:menus[0].indexOf('设为封面')});await work;assert.deepEqual(p.images.value,['/c.jpg','/a.jpg','/b.jpg']);
    const old=p.photoActions(1);p.auth.user={id:'seller-b'};p.images.value=['/new.jpg'];choose({tapIndex:menus[1].indexOf('删除照片')});await old;assert.deepEqual(p.images.value,['/new.jpg']);
  }finally{p.close();}
});
test('九张照片不再打开选图，上传期间删除不可改变已选照片',async()=>{
  let pickerCalls=0;const p=page({uni:{pageScrollTo(){},showActionSheet(){pickerCalls++;}}});
  try{p.images.value=Array.from({length:9},(_,i)=>'/'+i+'.jpg');await p.choose();assert.equal(pickerCalls,0);p.uploading.value=true;p.removePhoto(0);assert.equal(p.images.value.length,9);p.uploading.value=false;p.removePhoto(0);assert.equal(p.images.value[0],'/1.jpg');}finally{p.close();}
});
test('收起键盘恢复底部操作，不修改用户输入',()=>{
  let hidden=0;const p=page({uni:{pageScrollTo(){},hideKeyboard(){hidden++;}}});
  try{fill(p);p.focusedField.value='description';p.keyboardHeight.value=260;p.finishEditing();assert.equal(hidden,1);assert.equal(p.focusedField.value,'');assert.equal(p.keyboardHeight.value,0);assert.equal(p.description.value,'内页有少量笔记，支持校园当面验货。');}finally{p.close();}
});

test('拍照只选一张，相册按剩余张数选图；取消不抹掉其他字段错误',async()=>{
  const uploads=[];let selection=0,cancel=false;
  const p=page({uploadImages:async(category,count,details,options)=>uploads.push({count,source:options.sourceType}),uni:{pageScrollTo(){},hideKeyboard(){},showActionSheet:options=>cancel?options.fail({errMsg:'showActionSheet:fail cancel'}):options.success({tapIndex:selection})}});
  try{p.images.value=['/a.jpg','/b.jpg'];await p.choose();assert.deepEqual(uploads[0],{count:1,source:['camera']});selection=1;await p.choose();assert.deepEqual(uploads[1],{count:7,source:['album']});p.invalidField.value='price';p.error.value='请输入大于 0 的价格';cancel=true;await p.choose();assert.equal(p.uploading.value,false);assert.equal(p.invalidField.value,'price');assert.equal(p.error.value,'请输入大于 0 的价格');assert.deepEqual(p.images.value,['/a.jpg','/b.jpg']);}finally{p.close();}
});

test('键盘只有收起事件没有blur时恢复发布栏，原生选图返回也复位残留焦点',async()=>{
  const p=page();
  try{fill(p);p.focusedField.value='price';p.keyboardChanged({detail:{height:260}});p.keyboardChanged({detail:{height:0}});assert.equal(p.focusedField.value,'');assert.equal(p.keyboardHeight.value,0);
    p.focusedField.value='description';p.keyboardHeight.value=260;p.hide();p.keyboardChanged({detail:{height:260}});await p.show();assert.equal(p.focusedField.value,'');assert.equal(p.keyboardHeight.value,0);assert.equal(p.description.value,'内页有少量笔记，支持校园当面验货。');
  }finally{p.close();}
});
test('下一项焦点任务在完成、离页或原生返回后不重新弹出键盘',async()=>{
  for(const cancel of [p=>p.finishEditing(),p=>p.hide(),p=>p.show()]){
    const p=page();try{p.focusedField.value='title';const next=p.editDescription();cancel(p);await next;assert.equal(p.focusedField.value,'');}finally{p.close();}
  }
});
test('发布响应丢失后保留草稿并阻止重复POST，核对确认前不能重发',async()=>{
  let created=0,modal;const p=page({request:async()=>{created++;throw Error('网络连接异常，操作可能已提交，请先刷新核对结果，避免重复提交');},uni:{pageScrollTo(){},hideKeyboard(){},showModal:options=>modal=options}});
  try{fill(p);await p.submit();await p.submit();assert.equal(created,1);assert.equal(p.uncertainPublish.value,true);assert.equal(p.title.value,'九成新高等数学教材');const confirming=p.confirmRetryPublish();await p.submit();assert.equal(created,1);modal.success({confirm:false});await confirming;assert.equal(p.uncertainPublish.value,true);const retry=p.confirmRetryPublish();modal.success({confirm:true});await retry;assert.equal(p.uncertainPublish.value,false);await p.submit();assert.equal(created,2);}finally{p.close();}
});
test('业务明确拒绝可以直接改正重试，不与提交结果未知混淆',async()=>{
  let created=0;const p=page({request:async()=>{created++;if(created===1)throw Error('分类已停用');return '88';}});
  try{fill(p);await p.submit();assert.equal(p.uncertainPublish.value,false);await p.submit();assert.equal(created,2);assert.deepEqual(p.routes,['/pages/goods/detail?id=88']);}finally{p.close();}
});
test('成功响应缺少合法商品ID不能清草稿或假称成功，需先核对发布结果',async()=>{
  for(const value of [null,undefined,{},true,[],0,-1,'', 'undefined','1.5']){
    const p=page({request:async()=>value});try{fill(p);await p.submit();assert.equal(p.title.value,'九成新高等数学教材');assert.equal(p.images.value.length,1);assert.equal(p.uncertainPublish.value,true);assert.deepEqual(p.notices,[]);assert.deepEqual(p.routes,[]);}finally{p.close();}
  }
});
test('旧账号重试确认不解除新账号的发布状态',async()=>{
  let modal;const p=page({uni:{pageScrollTo(){},showModal:options=>modal=options}});
  try{p.uncertainPublish.value=true;const confirming=p.confirmRetryPublish();p.auth.user={id:'seller-b'};p.uncertainPublish.value=true;modal.success({confirm:true});await confirming;assert.equal(p.uncertainPublish.value,true);}finally{p.close();}
});

test('用户切换到另一输入框后，旧下一项任务不能抢回焦点',async()=>{
  const p=page();try{p.focusInput('title');const work=p.editDescription();p.focusInput('price');await work;assert.equal(p.focusedField.value,'price');}finally{p.close();}
});
test('发布请求未结束时防重复提交，页面隐藏后成功不抢路由，返回才完成跳转',async()=>{
  const pending=deferred();let posts=0;const p=page({request:async(path,method)=>{if(method==='POST'){posts++;return pending.promise;}return [];}});
  try{fill(p);const sending=p.submit();await p.submit();assert.equal(posts,1);p.hide();pending.resolve('91');await sending;assert.deepEqual(p.routes,[]);assert.equal(p.publishedId.value,'91');assert.equal(p.title.value,'九成新高等数学教材');await p.submit();assert.equal(posts,1);p.show();assert.deepEqual(p.routes,['/pages/goods/detail?id=91']);assert.equal(p.title.value,'');assert.equal(p.publishedId.value,'');}finally{p.close();}
});
test('结果未知时核对入口防连点，导航失败或返回可重新进入且不清草稿',async()=>{
  const routes=[],notices=[];const p=page({notify:message=>notices.push(message),uni:{pageScrollTo(){},hideKeyboard(){},navigateTo:options=>routes.push(options)}});
  try{fill(p);p.uncertainPublish.value=true;p.checkPublications();p.checkPublications();assert.equal(routes.length,1);assert.equal(routes[0].url,'/pages/mine/publications');routes[0].fail();p.checkPublications();assert.equal(routes.length,2);p.hide();routes[1].fail();p.show();assert.equal(notices.length,1);assert.equal(p.uncertainPublish.value,true);assert.equal(p.title.value,'九成新高等数学教材');}finally{p.close();}
});

test('发布页隐藏后的失败只保留错误，不关闭其他页面正在使用的键盘',async()=>{
  const pending=deferred();let hides=0;const p=page({request:()=>pending.promise,uni:{pageScrollTo(){},hideKeyboard:()=>hides++}});
  try{fill(p);const work=p.submit();const before=hides;p.hide();pending.reject(Error('网络连接异常，操作可能已提交'));await work;assert.equal(hides,before);assert.equal(p.uncertainPublish.value,true);assert.equal(p.title.value,'九成新高等数学教材');}finally{p.close();}
});
test('原生拍照或相册造成临时隐藏，返回不作废同账号已开始的图片上传',async()=>{
  const pending=deferred();const p=page({uploadImages:async(category,count,details,options)=>{await pending.promise;options.onUploaded('/uploads/goods/returned.jpg',1);return ['/uploads/goods/returned.jpg'];}});
  try{p.title.value='原生拍照前填写的标题';const work=p.choose();await new Promise(setImmediate);p.hide();p.show();assert.equal(p.uploading.value,true);pending.resolve();await work;assert.deepEqual(p.images.value,['/uploads/goods/returned.jpg']);assert.equal(p.uploading.value,false);assert.equal(p.focusedField.value,'');assert.equal(p.keyboardHeight.value,0);assert.equal(p.title.value,'原生拍照前填写的标题');}finally{p.close();}
});

test('edit loads the selected item and saves its revision without posting a new listing',async()=>{
 const calls=[];
 const p=page({request:async(path,method,body)=>{
   calls.push([path,method,body]);
   return method==='PUT'?17:{id:17,title:'校园实木书架',description:'九成新书架毕业转让，仅限校内自提',price:9.5,condition:'LIKE_NEW',deliveryMethod:'SELF_PICKUP',images:['/uploads/shelf.jpg'],categoryId:5,revision:8};
 }});
 p.load({edit:'17'});await p.loadEdit();
 assert.equal(p.title.value,'校园实木书架');
 p.categories.value=[{id:5,name:'生活'}];
 p.price.value='11';
 await p.submit();
 assert.deepEqual(calls.map(c=>c.slice(0,2)),[['/goods/17/edit','GET'],['/goods/17/edit','PUT']]);
 assert.equal(calls[1][2].revision,8);
 assert.equal(calls[1][2].deliveryMethod,'SELF_PICKUP');
 assert.equal(calls[1][2].price,11);
 assert.deepEqual(p.routes,['/pages/goods/detail?id=17']);
 p.close();
});
test('bad edit links and failed draft reads cannot create listings',async()=>{
 for(const edit of ['0','bad','42']){
   let saves=0;
   const p=page({request:async(path,method)=>{if(method!=='GET')saves++;throw Error('不可编辑')}});
   p.load({edit});await p.loadEdit();fill(p);await p.submit();
   assert.ok(p.editError.value);assert.equal(saves,0);p.close();
 }
});
