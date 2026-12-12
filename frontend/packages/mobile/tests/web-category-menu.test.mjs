import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCategoryMenu } from '../src/web/category-menu.mjs';

function setup(t) {
  t.mock.timers.enable({apis:['setTimeout']});
  const open = {value:false};
  return {open, menu:createCategoryMenu(open), advance:ms=>t.mock.timers.tick(ms)};
}

test('鼠标经过立即展开，斜向移入目录不闪退，离开后收起', t=>{
  const {open,menu,advance}=setup(t);
  menu.enter('mouse');
  assert.equal(open.value,true);
  menu.leave('mouse');
  advance(100);
  menu.enter('mouse');
  advance(200);
  assert.equal(open.value,true);
  menu.leave('mouse');
  advance(200);
  assert.equal(open.value,false);
});

test('悬停后的第一次点击保持展开，再点击可关闭', t=>{
  const {open,menu}=setup(t);
  menu.enter('mouse');
  menu.activate();
  assert.equal(open.value,true);
  menu.activate();
  assert.equal(open.value,false);
});

test('触屏点击切换，键盘展开不受之前的离开计时影响', t=>{
  const {open,menu,advance}=setup(t);
  menu.enter('touch');
  assert.equal(open.value,false);
  menu.activate();
  menu.leave('touch');
  advance(300);
  assert.equal(open.value,true);
  menu.activate();
  assert.equal(open.value,false);
  menu.enter('mouse');
  menu.leave('mouse');
  menu.close();
  menu.activate();
  advance(300);
  assert.equal(open.value,true);
  menu.close();
  assert.equal(open.value,false);
});

test('导航和分类目录直接显示分类名，触发器只读一次', ()=>{
  const source=path=>readFileSync(new URL('../src/'+path,import.meta.url),'utf8');
  const shell=source('web/DesktopShell.vue');
  const trigger=shell.slice(shell.indexOf('class="web-categories-trigger"'),shell.indexOf('</button>',shell.indexOf('class="web-categories-trigger"')));
  assert.equal(trigger.split('全部分类').length-1,1);
  for(const template of [shell.slice(shell.indexOf('id="web-category-menu"'),shell.indexOf('</header>')),source('pages/home/categories.vue')]){
    assert.match(template,/category[.]name/);
    assert.doesNotMatch(template,/padStart|category-index/);
  }
});
