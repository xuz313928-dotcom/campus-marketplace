import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source=fs.readFileSync(new URL('../src/App.vue',import.meta.url),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1]
 .replace(/^import .*$/gm,'').replaceAll('import.meta.env.VITE_WEB_PORTAL','webPortal').replace('export default','return');
function launch(hash){
 const navigation=[],scheduled=[],replacements=[];
 const window={location:{hash},history:{state:{},replaceState(state,title,next){replacements.push(next);window.location.hash=next;}}};
 const uni={switchTab:args=>navigation.push(args.url),reLaunch:args=>navigation.push(args.url)};
 const app=new Function('window','uni','installNavigationRecovery','mountWebShell','setTimeout','webPortal',source)(window,uni,()=>({recover:()=>false}),()=>{},fn=>scheduled.push(fn),'true');
 app.onLaunch();for(const fn of scheduled)fn();
 return {navigation,replacements,hash:window.location.hash};
}
test('网页根地址只规范首页地址，不重复切换当前页打断首次显示',()=>{
 for(const entry of ['','#','#/']){const result=launch(entry);assert.equal(result.hash,'#/pages/home/index');assert.deepEqual(result.replacements,['#/pages/home/index']);assert.deepEqual(result.navigation,[]);}
});
test('直接进入首页保留原路由，由原生页面生命周期加载视频与商品',()=>{
 const result=launch('#/pages/home/index');assert.deepEqual(result.replacements,[]);assert.deepEqual(result.navigation,[]);
});
test('网页登录和业务深链接不被启动流程重定向',()=>{
 for(const path of ['#/pages/auth/index?redirect=orders','#/pages/goods/detail?id=7']){const result=launch(path);assert.equal(result.hash,path);assert.deepEqual(result.navigation,[]);}
});
