import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const web = name => readFile(new URL('../src/web/' + name, import.meta.url),'utf8');

test('the campus scene decorates the desktop footer without intercepting its links',async()=>{
 const shell = await web('DesktopShell.vue');
 const footer = shell.match(/<footer[\s\S]*?<\/footer>/)[0];
 assert.match(footer,/class="footer-campus" aria-hidden="true"/);
 for(const route of ['search','community','assistant']){
  assert.ok(footer.includes('href="#/pages/'+route+'/index"'));
  assert.ok(footer.includes("navigate('/pages/"+route+"/index')"));
 }
 assert.match(footer,/branding\.logoUrl/);
 assert.match(footer,/@click="top"/);
 const css = await web('reference-pages.css');
 assert.match(css,/\.footer-campus\s*\{[^}]*pointer-events:none/);
 assert.ok(css.includes("url('./assets/campus-skyline.svg')"));
 assert.match(css,/data-photo-motion=.on.[^}]*footer-campus[^}]*--footer-shift/);
 const scene = await web('assets/campus-skyline.svg');
 assert.doesNotMatch(scene,/<script|<image|href="(?!#)/);
 for(const [,id] of scene.matchAll(/href="#([^"]+)"/g))assert.ok(scene.includes('id="'+id+'"'),id);
});
