import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {galleryRows} from '../src/web/business.mjs';

test('gallery splits unique destinations and loops with equal tile speed',()=>{
 for(const count of [7,9,10,11,12]){
  const cards=Array.from({length:count},(_,id)=>({path:'/pages/'+id}));
  const rows=galleryRows([...cards,cards[0]]);
  assert.deepEqual(rows.flatMap(row=>row.cards),cards);
  assert.equal(rows.length,2);
  for(const row of rows){
   assert.ok(row.copies>=2);
   assert.ok((row.copies-1)*row.cards.length>=5);
   assert.equal(row.duration,row.cards.length*5.2);
  }
 }
 assert.deepEqual(galleryRows([]),[]);
});
test('desktop gallery uses opposing tracks, separate zoom layers and a static alternative',async()=>{
 const read=name=>readFile(new URL('../src/web/'+name,import.meta.url),'utf8');
 const home=await read('DepartmentHome.vue'),gallery=await read('CampusGallery.vue');
 assert.match(home,/<CampusGallery v-if="webPortal&&showMarketing"/);
 assert.ok(home.includes('>:not(.market-opening,.campus-guide) :deep(*)'));
 assert.ok(gallery.includes('campus-photo-motion'));
 for(const token of ['animation-direction:reverse','scale(1.1)','scale(1.07)','prefers-reduced-motion:reduce','aria-pressed','aria-hidden','catalogPath(','focus-visible','animation-play-state:paused'])assert.ok(gallery.includes(token),token);
});
