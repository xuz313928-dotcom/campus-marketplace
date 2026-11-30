import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {campaignTarget,campaignIndex,isBuiltInCampaign,campaignsAt,campaignArtwork} from '../src/lib/campaign.mjs';
const {pages}=JSON.parse(fs.readFileSync(new URL('../src/pages.json',import.meta.url),'utf8'));
test('宣传仅进入已注册站内业务页面，查询参数保持中文',()=>{assert.equal(campaignTarget('/pages/search/index?keyword=耳机',pages),'/pages/search/index?keyword=耳机');assert.equal(campaignTarget('/',pages),'/pages/home/index');for(const path of ['javascript:alert(1)','https://other.test','//other.test','/pages/unknown','/pages/home/index#evil'])assert.equal(campaignTarget(path,pages),'');});
test('轮播上一张和下一张循环，空列表不产生非法下标',()=>{assert.equal(campaignIndex(0,2,-1),1);assert.equal(campaignIndex(1,2,1),0);assert.equal(campaignIndex(0,0,1),0)});

test('桌面内置海报使用统一宣传版式，管理员上传的图片、视频及覆盖文案保持原配置',()=>{
 assert.equal(isBuiltInCampaign({imageUrl:'/api/site/assets/market-launch.svg',textTone:'NONE'}),true);
 assert.equal(isBuiltInCampaign({imageUrl:'/api/site/assets/campus-stories.svg?v=1',textTone:'NONE'}),true);
 assert.equal(isBuiltInCampaign({imageUrl:'/api/site/assets/market-launch.svg',textTone:'LIGHT'}),false);
 assert.equal(isBuiltInCampaign({imageUrl:'/uploads/goods/actual.png',textTone:'NONE'}),false);
 assert.equal(isBuiltInCampaign({imageUrl:'/api/site/assets/market-launch.svg',videoUrl:'/uploads/posts/actual.mp4',textTone:'NONE'}),false);
 assert.equal(isBuiltInCampaign({imageUrl:'https://other.test/api/site/assets/market-launch.svg',textTone:'NONE'}),false);
});

test('宣传位置互不串用，历史轮播归首页，排序不修改响应',()=>{const rows=[{id:2,placement:'AUTH',sortOrder:3},{id:1,sortOrder:0},{id:3,placement:'AUTH',sortOrder:1},{id:4,placement:'COMMUNITY'}];assert.deepEqual(campaignsAt(rows,'HOME').map(x=>x.id),[1]);assert.deepEqual(campaignsAt(rows,'AUTH').map(x=>x.id),[3,2]);assert.equal(rows[0].id,2);assert.deepEqual(campaignsAt(rows,'BAD'),[]);assert.deepEqual(campaignsAt(null),[]);});
test('管理员可显式启停分栏和替换网页素材，视频始终使用视频版式',()=>{const row={imageUrl:'/api/site/assets/market-launch.svg',textTone:'NONE',desktopEditorial:false};assert.equal(isBuiltInCampaign(row),false);assert.equal(campaignArtwork(row),row.imageUrl);row.desktopEditorial=true;row.desktopImageUrl='/uploads/goods/managed.png';assert.equal(isBuiltInCampaign(row),true);assert.equal(campaignArtwork(row),'/uploads/goods/managed.png');row.videoUrl='/uploads/posts/actual.mp4';assert.equal(isBuiltInCampaign(row),false);});
