import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {webLinks,webRoute,webSearchPath,webSearchKeyword,webSection,webTarget,webWorkspace,workspaceGroups,accountWorkspaceGroups,workspaceLinkActive,webExperience,webHasPageHeading} from '../src/web/navigation.mjs';
const {pages}=JSON.parse(fs.readFileSync(new URL('../src/pages.json',import.meta.url),'utf8'));
test('桌面导航沿用已注册业务路由，预约、订单、商品与个人资料分组正确',()=>{
 for(const link of webLinks)assert.equal(webRoute('#'+link.path,pages).known,true);
 assert.equal(webRoute('#/',pages).path,'/pages/home/index');
 assert.equal(webSection('/pages/goods/detail'),'catalog');assert.equal(webSection('/pages/reservations/detail'),'messages');
 assert.equal(webSection('/pages/orders/detail'),'orders');assert.equal(webSection('/pages/mine/settings'),'account');
 assert.equal(webRoute('#/unknown',pages).known,false);
});
test('桌面搜索保持中文与特殊字符，空词使用搜索入口，超长关键词受限',()=>{
 const path=webSearchPath(' 手机 & iPad ');assert.equal(new URLSearchParams(path.split('?')[1]).get('keyword'),'手机 & iPad');
 assert.equal(webSearchPath('  '),'/pages/search/index');assert.equal(new URLSearchParams(webSearchPath('手'.repeat(120)).split('?')[1]).get('keyword').length,100);
});

test('同页导航保留买卖身份、预约与发布类型，查询顺序不制造重复跳转',()=>{
 assert.notEqual(webTarget('#/pages/orders/index?role=buyer'),webTarget('/pages/orders/index?role=seller'));
 assert.equal(webTarget('#/pages/orders/index?status=PAID&role=seller'),webTarget('/pages/orders/index?role=seller&status=PAID'));
 assert.equal(webTarget('#/'),'/pages/home/index');
 assert.equal(workspaceLinkActive('/pages/orders/index?status=PAID','/pages/orders/index?role=buyer'),true);
 assert.equal(workspaceLinkActive('/pages/orders/index?role=seller','/pages/orders/index?role=buyer'),false);
 assert.equal(workspaceLinkActive('/pages/messages/index?section=reservations','/pages/messages/index'),false);
 assert.equal(workspaceLinkActive('/pages/messages/index?section=reservations','/pages/messages/index?section=reservations'),true);
});
test('工作台入口按页面职责出现，个人中心概览与详情页不强制套侧栏',()=>{
 for(const group of workspaceGroups)for(const link of group.links)assert.equal(webRoute('#'+link.path,pages).known,true,link.path);
 for(const group of accountWorkspaceGroups)for(const link of group.links)assert.equal(webRoute('#'+link.path,pages).known,true,link.path);
 assert.equal(webWorkspace('/pages/community/index'),'');
 assert.equal(webWorkspace('/pages/community/publish'),'editor');
 assert.equal(webWorkspace('/pages/credit/index'),'');
 assert.equal(webWorkspace('/pages/mine/index'),'');
 assert.equal(webWorkspace('/pages/orders/detail'),'');
 assert.equal(webWorkspace('/pages/reservations/detail'),'');
 assert.equal(webWorkspace('/pages/goods/detail'),'');
 assert.equal(webWorkspace('/pages/mine/favorites'),'');
 assert.equal(webWorkspace('/pages/mine/history'),'');
 assert.equal(webWorkspace('/pages/mine/publications'),'');
 assert.equal(webWorkspace('/pages/mine/settings'),'');
 assert.equal(webWorkspace('/pages/auth/index'),'');
});

test('宣传布局只接管登录与未登录消息，已登录会话和业务页面保留原流程',()=>{
 assert.equal(webExperience('/pages/auth/index',false),'auth');
 assert.equal(webExperience('/pages/messages/index',false),'message-welcome');
 assert.equal(webExperience('/pages/messages/index',true),'');
 assert.equal(webExperience('/pages/chat/index',false),'');
 assert.equal(webExperience('/pages/orders/detail',true),'');
 assert.equal(webExperience('/pages/community/index',true),'');
});

test('主导航包含明确首页、独立集市及业务入口，详情页的选中状态保持在对应业务',()=>{
 assert.deepEqual(webLinks.map(x=>x.label),['首页','闲置集市','校园动态','消息与预约','我的订单','个人中心']);
 assert.equal(new Set(webLinks.map(x=>x.path)).size,webLinks.length);
 for(const link of webLinks)assert.equal(webSection(link.path),link.section);
 assert.equal(webSection('/pages/search/image'),'catalog');assert.equal(webSection('/pages/assistant/index'),'help');assert.equal(webSection('/pages/auth/index'),'');
 assert.equal(webLinks.find(x=>x.section==='orders').private,true);assert.equal(webLinks.find(x=>x.section==='account').private,true);
});
test('商品页使用自身标题和导航，公共框架不在页脚前重复渲染标题',()=>{
 for(const path of ['/pages/chat/index','/pages/assistant/index','/pages/messages/index','/pages/auth/index','/pages/search/index','/pages/search/image','/pages/goods/detail'])assert.equal(webHasPageHeading(path),false);
 assert.equal(webHasPageHeading('/pages/mine/index'),false);
 assert.equal(webHasPageHeading('/pages/orders/detail'),false);
 assert.equal(webHasPageHeading('/pages/reservations/detail'),false);
 assert.equal(webHasPageHeading('/pages/credit/index'),false);
});


test('全部注册学生页面都有明确网页框架，目录与会话不叠加第二个标题',async()=>{
 const {pageLayouts,webPageLayout}=await import('../src/web/page-layout.mjs');
 const routes=JSON.parse(fs.readFileSync(new URL('../src/pages.json',import.meta.url),'utf8')).pages.map(x=>'/'+x.path).sort();
 assert.deepEqual(Object.keys(pageLayouts).sort(),routes);
 for(const path of routes)assert.notEqual(webPageLayout(path).kind,'utility',path);
 for(const path of ['/pages/search/index','/pages/search/image','/pages/chat/index','/pages/assistant/index'])assert.equal(webHasPageHeading(path),false);
 assert.equal(webPageLayout('/pages/orders/detail').kind,'trade-detail');assert.equal(webPageLayout('/pages/mine/settings').kind,'settings');
});

test('网页搜索回显使用页面已解码的关键词，保留中文、特殊字符和字面编码',()=>{
 for(const keyword of ['手机','手机 & iPad','100% 新','%E6%89%8B'])assert.equal(webSearchKeyword({route:'pages/search/index',options:{keyword}}),keyword);
 assert.equal(webSearchKeyword({route:'pages/search/index',options:{}}),'');
 assert.equal(webSearchKeyword({route:'pages/community/index',options:{keyword:'旧页'}}),null);
 assert.equal(webSearchKeyword(undefined),null);
});


test('主站手机导航保留浏览入口，编辑、登录和交易详情不叠加底栏',async()=>{
 const {webMobileDockVisible}=await import('../src/web/page-layout.mjs');
 for(const path of ['/pages/home/index','/pages/search/index','/pages/community/index','/pages/messages/index','/pages/mine/index','/pages/orders/index'])assert.equal(webMobileDockVisible(path),true,path);
 for(const path of ['/pages/auth/index','/pages/publish/index','/pages/community/publish','/pages/goods/detail','/pages/orders/detail','/pages/reservations/detail','/pages/chat/index','/pages/assistant/index','/pages/mine/settings'])assert.equal(webMobileDockVisible(path),false,path);
});
