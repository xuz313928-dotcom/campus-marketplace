import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { reactive, computed } from 'vue';
const source=fs.readFileSync(new URL('../src/components/ReviewComposer.vue',import.meta.url),'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import.*$/gm,'');
function composer(options={}){
 const props=reactive({rating:0,content:'',disabled:false,submitting:false,requireContent:false,...options}),events=[];
 const emit=(type,value)=>{events.push([type,value]);if(type==='update:rating')props.rating=value;if(type==='update:content')props.content=value;};
 const value=vm.runInNewContext(source+';({canSubmit,ratingLabel,changeRating,changeContent,ratingKeyDown,submit})',{computed,defineProps:()=>props,defineEmits:()=>emit});
 return {...value,props,events};
}
test('评分必须为1至5整数，组件不会提交未选择或非法评分',()=>{
 const c=composer();c.submit();assert.equal(c.events.length,0);
 for(const value of [0,-1,6,2.5,NaN]){c.changeRating(value);assert.equal(c.events.length,0);}
 c.changeRating(2);c.submit();assert.equal(c.props.rating,2);assert.equal(c.ratingLabel.value,'不太满意');assert.equal(c.events.at(-1)[0],'submit');
});
test('线上评价必填内容，线下评价允许只评分，均保留原始输入供父页面处理',()=>{
 const c=composer({rating:4,requireContent:true,content:'  \n '});assert.equal(c.canSubmit.value,false);c.submit();assert.equal(c.events.length,0);
 c.changeContent('  如实描述体验  ');assert.equal(c.props.content,'  如实描述体验  ');assert.equal(c.canSubmit.value,true);
 c.props.requireContent=false;c.changeContent('');assert.equal(c.canSubmit.value,true);c.submit();assert.equal(c.events.at(-1)[0],'submit');
});
test('提交中与父页面禁用期间均不发出编辑或提交事件',()=>{
 for(const mode of ['submitting','disabled']){
  const c=composer({rating:5,content:'真实体验',[mode]:true});c.changeRating(1);c.changeContent('覆盖草稿');c.submit();c.ratingKeyDown({key:'1',preventDefault:()=>assert.fail('disabled shortcut')});
  assert.equal(c.events.length,0);assert.equal(c.props.content,'真实体验');assert.equal(c.canSubmit.value,false);
 }
});
test('文字限制与计数保持500字上限，超长父级输入不允许提交',()=>{
 const c=composer({rating:3});c.changeContent('字'.repeat(501));assert.equal(c.props.content.length,500);assert.equal(c.canSubmit.value,true);
 c.props.content='字'.repeat(501);assert.equal(c.canSubmit.value,false);const n=c.events.length;c.submit();assert.equal(c.events.length,n);
});
test('键盘可选择星级且不会越界，Tab交给正常焦点导航',()=>{
 const c=composer();let prevented=0;const key=value=>c.ratingKeyDown({key:value,preventDefault:()=>prevented++});
 key('ArrowRight');assert.equal(c.props.rating,1);key('End');assert.equal(c.props.rating,5);key('ArrowUp');assert.equal(c.props.rating,5);key('2');assert.equal(c.props.rating,2);key('Home');key('ArrowLeft');assert.equal(c.props.rating,1);
 const n=prevented;key('Tab');assert.equal(prevented,n);
});