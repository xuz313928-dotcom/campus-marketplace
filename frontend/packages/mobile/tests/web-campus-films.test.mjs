import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {filmLines} from '../src/web/department.mjs';

test('video headlines break at a meaningful divider without losing the rest of the title',()=>{
 assert.deepEqual(filmLines(' 课间片刻 ｜ 一杯热饮的时间 '),['课间片刻','一杯热饮的时间']);
 assert.deepEqual(filmLines('【测试】散步 | 东门 | 傍晚'),['散步','东门 | 傍晚']);
 assert.deepEqual(filmLines('图书馆'),['图书馆']);
 assert.deepEqual(filmLines(''),['校园视频']);
});

test('desktop films retain real playback, cover fallback and community navigation',async()=>{
 const source=await readFile(new URL('../src/web/DepartmentHome.vue',import.meta.url),'utf8');
 const films=source.match(/<section v-if="videos.length"[\s\S]*?<\/section>/)[0];
 assert.match(films,/webPortal\?'campus-films':'dept-community'/);
 assert.match(films,/videos\.slice\(0,3\)/);
 assert.match(films,/go\(videoPath\(post\)\)/);
 assert.match(source,/community\/detail\?id='\+encodeURIComponent\(post.id\)\+'\&autoplay=1/);
 assert.match(films,/href="#\/pages\/community\/index"/);
 assert.match(films,/v-lazy-source="media\(post.images\[0\]\)"/);
 assert.match(films,/video v-else :src="media\(post.videoUrl\)"/);
 assert.match(films,/class="dept-community-photo"/);
});
