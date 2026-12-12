import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css=name=>readFileSync(new URL('../src/web/'+name,import.meta.url),'utf8');
test('desktop links keep hover feedback without decorative rules',()=>{
 const reference=css('reference-pages.css');
 assert.doesNotMatch(reference,/\.directory-grid a[^{}]*::after|\.catalogue-category[^{}]*\{[^}]*border-bottom/);
 assert.doesNotMatch(css('department.css'),/text-decoration:\s*underline/);
 assert.doesNotMatch(css('business.css'),/\.selected span\{[^}]*border-bottom/);
 assert.doesNotMatch(css('editorial.css'),/\.editorial-(?:link|footer-invitation a)\{[^}]*border-bottom/);
 assert.match(reference,/\.directory-grid a:hover/);
 assert.match(reference,/\.campus-directory [^{]+:focus-visible\{outline:2px/);
});

test('shared page controls lose their underline only on the web build',()=>{
 const reference=css('reference-pages.css');
 for(const selector of ['.text-search-link','.reviews-product-link','.refund-footer','.case-tabs','.role-tab']){
  assert.ok(reference.split('}').some(rule=>rule.includes('html.campus-web')&&rule.includes(selector)&&rule.includes('border-bottom:0!important')),selector);
 }
 assert.match(reference,/\.journal-order:hover \.journal-order-title\{[^}]*text-decoration:none/);
 assert.match(reference,/\.catalogue-order-button\.is-active::before[^}]*content:none/);
});

test('wide account navigation does not reintroduce rules under each role',()=>{
 const styles=css('../styles/account-pages.css');
 const rule=styles.match(/html\.campus-web\[data-web-page\] body #app \.account-sheet :is\(\.hub-switch-tabs,\.journal-roles\) uni-button\s*\{[^}]*\}/);
 assert.ok(rule);
 assert.doesNotMatch(rule[0],/border-bottom/);
});
