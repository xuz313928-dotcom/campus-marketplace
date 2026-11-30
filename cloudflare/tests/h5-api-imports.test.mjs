import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {assertH5ApiImports} from '../scripts/h5-api-imports.mjs';
const require=createRequire(new URL('../../frontend/packages/mobile/package.json',import.meta.url));
const {babelParse}=require('vue/compiler-sfc');
test('生产 bundle 拒绝把 H5 空 uni 对象作为导航或搜索存储服务',()=>{
 for(const source of ['window.uni={};openPage(path,uni);','readSearchHistory(uni,scope);'])assert.throws(()=>assertH5ApiImports(source,babelParse),/空的 uni/);
});
test('允许编译后的独立 API 导入和显式适配器，兼容全局占位对象',()=>{
 assert.doesNotThrow(()=>assertH5ApiImports('import {switchTab as s,getStorageSync as g} from "./index.js";window.uni={};const api={switchTab:o=>s(o),getStorageSync:k=>g(k)};openPage(path,api);',babelParse));
});
