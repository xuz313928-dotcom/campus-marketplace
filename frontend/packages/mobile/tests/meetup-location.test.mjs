import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { ref, computed, watch, nextTick, reactive } from 'vue';
import { normalizeMeetupLocation, meetupLocationPayload, navigationAvailable, meetupNavigationUrl, navigateToMeetup, locationFailure } from '../src/lib/meetup-location.mjs';
import { amapRequest, resolveAmapPosition } from '../src/lib/amap-web.mjs';
const point = { name: '校门', address: '学校南门', latitude: 30.25, longitude: 120.15, coordinateSystem: 'GCJ02' };

test('文字地点和不完整坐标不能导航，也不会隐式生成坐标', () => {
  for (const p of [null, {}, { meetupPlace: '图书馆' }, { ...point, latitude: null }, { ...point, latitude: '' }, { ...point, latitude: true }, { ...point, longitude: [] }, { ...point, coordinateSystem: 'WGS84' }, { ...point, coordinateSystem: null }]) {
    assert.equal(normalizeMeetupLocation(p), null); assert.equal(navigationAvailable(p), false); assert.deepEqual(meetupLocationPayload(p), {});
  }
});
test('规范化真实数字坐标、零坐标和响应字段，拒绝越界及非有限值', () => {
  assert.deepEqual(normalizeMeetupLocation({ meetupPlace: ' 校门 ', meetupAddress: '学校南门', meetupLatitude: '30.25', meetupLongitude: '120.15', meetupCoordinateSystem: 'GCJ02' }), point);
  assert.equal(normalizeMeetupLocation({ ...point, latitude: 0, longitude: 0 }).longitude, 0);
  for (const p of [{ latitude: 91 }, { longitude: -181 }, { latitude: NaN }, { longitude: Infinity }, { name: '' }, { address: '字'.repeat(256) }]) assert.equal(normalizeMeetupLocation({ ...point, ...p }), null);
});
test('预约payload保留地址坐标和坐标系，URI安全编码地点与经纬度顺序', () => {
  assert.deepEqual(meetupLocationPayload(point), { meetupAddress: '学校南门', meetupLatitude: 30.25, meetupLongitude: 120.15, meetupCoordinateSystem: 'GCJ02' });
  const url = new URL(meetupNavigationUrl({ ...point, name: '南门&to=恶意地址' }));
  assert.equal(url.origin, 'https://uri.amap.com'); assert.equal(url.searchParams.getAll('to').length, 1);
  assert.equal(url.searchParams.get('to'), '120.15,30.25,南门&to=恶意地址'); assert.equal(url.searchParams.get('mode'), 'walk');
  assert.throws(() => meetupNavigationUrl({ meetupPlace: '旧地点' }), /尚未标注/);
});
test('小程序打开真实目标坐标，失败不会伪装导航成功', async () => {
  const old = globalThis.uni;
  try {
    let args; globalThis.uni = { openLocation: value => { args = value; value.success(); } };
    await navigateToMeetup(point); assert.equal(args.latitude, 30.25); assert.equal(args.longitude, 120.15);
    globalThis.uni.openLocation = value => value.fail(); await assert.rejects(navigateToMeetup(point), /暂时无法打开地图/);
    await assert.rejects(navigateToMeetup({}), /尚未标注/);
  } finally { globalThis.uni = old; }
});
test('地图服务无结果、错误和超时分别处理', async () => {
  assert.equal(await amapRequest(cb => cb('no_data', {})), null);
  assert.deepEqual(await amapRequest(cb => cb('complete', { value: 1 })), { value: 1 });
  await assert.rejects(amapRequest(cb => cb('error', { info: 'INVALID_USER_SCODE' })), /INVALID_USER_SCODE/);
  await assert.rejects(amapRequest(() => {}, 5), /超时/);
  assert.match(locationFailure(new Error('PERMISSION_DENIED')), /权限/);
  assert.match(locationFailure(new Error('INVALID_USER_SCODE')), /配置/);
});

function preprocess(source, platform) {
  const stack = [true];
  return source.split('\n').filter(line => {
    const directive = line.trim().match(/^\/\/ #(ifdef|ifndef) (\S+)/);
    if (directive) { stack.push(stack.at(-1) && (directive[1] === 'ifdef' ? directive[2] === platform : directive[2] !== platform)); return false; }
    if (line.trim() === '// #endif') { stack.pop(); return false; }
    return stack.at(-1);
  }).join('\n');
}
function picker(platform = 'MP-WEIXIN', overrides = {}) {
  const raw = fs.readFileSync(new URL('../src/components/MeetupLocationPicker.vue', import.meta.url), 'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1];
  const source = preprocess(raw, platform).replace(/^import.*$/gm, '');
  const props = reactive({ modelValue: null, disabled: false }), events = []; let hide, unmount, choose;
  const context = { ref, computed, watch, nextTick, Math, Promise, request: async () => ({ enabled: true, webKey: 'unit-key' }), API_BASE: '/api', normalizeMeetupLocation, locationFailure, amapRequest, resolveAmapPosition,
    defineProps: () => props, defineEmits: () => (type, value) => events.push([type, value]), onHide: cb => { hide = cb; }, onBeforeUnmount: cb => { unmount = cb; }, uni: { chooseLocation: args => { choose = args; } }, ...overrides };
  const api = vm.runInNewContext(source + ';({openPicker,closePicker,clearPoint,opened,nativePicking,entryError,draft,pointName,confirmPoint,ready,initializing,initialize:typeof initializeMap!=="undefined"?initializeMap:null,keyword,searchPlaces:typeof searchPlaces!=="undefined"?searchPlaces:null,results,searching,mapError,locating,resolving,popup,popupChanged,mapSheet,canConfirm,trapFocus:typeof trapFocus!=="undefined"?trapFocus:null,locate:typeof locate!=="undefined"?locate:null,selectResult:typeof selectResult!=="undefined"?selectResult:null})', context);
  return { ...api, props, events, hide: () => hide(), unmount: () => unmount(), choose: () => choose };
}
test('微信选点请求不会重复发起，返回实际选点并保留页面hide兼容', async () => {
  const p = picker(); const running = p.openPicker(); p.openPicker(); assert.equal(p.events.length, 1);
  p.hide(); p.choose().success({ name: point.name, address: point.address, latitude: point.latitude, longitude: point.longitude }); await running;
  assert.equal(p.events[0][0], 'native-picking'); assert.equal(p.events[0][1], true);
  assert.deepEqual(p.events[1], ['update:modelValue', point]); assert.deepEqual(p.events[2], ['native-picking', false]);
});
test('微信取消不报错，权限失败给出可操作提示', async () => {
  const p = picker(); let running = p.openPicker(); p.choose().fail({ errMsg: 'chooseLocation:fail cancel' }); await running;
  assert.equal(p.entryError.value, ''); assert.equal(p.events.some(e => e[0] === 'update:modelValue'), false);
  running = p.openPicker(); p.choose().fail({ errMsg: 'chooseLocation:fail auth deny' }); await running; assert.match(p.entryError.value, /权限/);
});
test('微信选点未返回时卸载组件，迟到坐标不能污染新页面', async () => {
  const p = picker(); const running = p.openPicker(); p.unmount(); p.choose().success(point); await running;
  assert.equal(p.events.some(e => e[0] === 'update:modelValue'), false);
});
test('地图配置迟到响应不能在关闭后初始化地图', async () => {
  let finish, called = false;
  const p = picker('H5', { request: () => new Promise(resolve => { finish = resolve; }), loadAmap: () => { called = true; } });
  await p.openPicker(); const pending = p.initialize(); p.closePicker(); finish({ enabled: true, webKey: 'unit-key' }); await pending;
  assert.equal(called, false); assert.equal(p.ready.value, false);
});
test('地图选点确认必须有合法坐标和地点名称；关闭不修改原保存值', async () => {
  const p = picker('H5'); await p.openPicker(); p.confirmPoint(); assert.equal(p.events.length, 0);
  p.draft.value = point; p.pointName.value = ''; p.confirmPoint(); assert.equal(p.events.length, 0);
  p.pointName.value = ' 新校门 '; p.confirmPoint(); assert.equal(p.events.length, 1); assert.equal(p.events[0][1].name, '新校门'); assert.equal(p.opened.value, false);
});

test('搜索词改变后，上一轮迟到的POI结果不能覆盖新输入', async () => {
  let complete;
  const sdk = { Map: class { on() {} destroy() {} }, Geocoder: class {}, PlaceSearch: class { search(keyword, cb) { complete = cb; } } };
  const p = picker('H5', { loadAmap: async () => sdk });
  await p.openPicker(); await p.initialize();
  p.keyword.value = '旧校名'; await nextTick(); const running = p.searchPlaces();
  p.keyword.value = '新校名'; await nextTick();
  complete('complete', { poiList: { pois: [{ name: '旧结果', location: { lng: 120.1, lat: 30.2 } }] } }); await running;
  assert.equal(p.results.value.length, 0); assert.equal(p.searching.value, false);
});
test('H5加载器只设置代理地址和公开Key，错误后允许重试', async () => {
  const oldWindow = globalThis.window, oldDocument = globalThis.document;
  const scripts = []; const sdk = { Map() {}, PlaceSearch() {}, Geocoder() {}, Geolocation() {} };
  try {
    globalThis.window = { location: { href: 'https://campus.example/#/goods' } };
    globalThis.document = { createElement: () => ({ remove() { this.removed = true; } }), head: { appendChild: script => scripts.push(script) } };
    const { loadAmap } = await import('../src/lib/amap-web.mjs?loader-test');
    await assert.rejects(loadAmap({ enabled: false }, '/api'), /尚未配置/);
    const first = loadAmap({ enabled: true, webKey: 'public-unit-key' }, '/api');
    assert.deepEqual(window._AMapSecurityConfig, { serviceHost: 'https://campus.example/api/maps/amap/_AMapService' });
    assert.equal(new URL(scripts[0].src).searchParams.has('jscode'), false);
    scripts[0].onerror(); await assert.rejects(first, /加载失败/); assert.equal(scripts[0].removed, true);
    const second = loadAmap({ enabled: true, webKey: 'public-unit-key' }, '/api');
    window.AMap = sdk; scripts[1].onload(); assert.equal(await second, sdk);
    await assert.rejects(loadAmap({ enabled: true, webKey: 'changed-key' }, '/api'), /刷新/);
  } finally { globalThis.window = oldWindow; globalThis.document = oldDocument; }
});
function focusFixture() {
  const listeners = new Map();
  const doc = { activeElement: null,
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
  };
  const fire = (type, event) => { for (const fn of listeners.get(type) || []) fn(event); };
  const element = name => ({ name, isConnected: true, disabled: false, tabIndex: 0,
    focus() { doc.activeElement = this; fire('focusin', { target: this }); },
    hasAttribute(key) { return key === 'disabled' && this.disabled; },
    getAttribute(key) { return key === 'aria-disabled' && this.disabled ? 'true' : null; },
    closest() { return null; }, getClientRects() { return [{}]; },
  });
  const opener = element('opener'), close = element('close'), search = element('search'), confirm = element('confirm'), outside = element('outside'), sheet = element('sheet');
  sheet.tabIndex = -1; sheet.querySelector = () => search;
  sheet.querySelectorAll = () => [close, search, confirm];
  sheet.contains = value => [sheet, close, search, confirm].includes(value);
  doc.activeElement = opener;
  const p = picker('H5', { document: doc, getComputedStyle: () => ({ visibility: 'visible' }), request: () => new Promise(() => {}) });
  p.mapSheet.value = sheet; p.popup.value = { open() {}, close: () => p.popupChanged({ show: false }) };
  const key = (value, shiftKey = false) => { let prevented = false, stopped = false; fire('keydown', { key: value, shiftKey, preventDefault() { prevented = true; }, stopPropagation() { stopped = true; } }); return { prevented, stopped }; };
  const flush = () => new Promise(resolve => setImmediate(resolve));
  return { p, doc, opener, close, search, confirm, outside, sheet, key, flush, listenerCount: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0) };
}

test('H5抽屉打开聚焦搜索，Tab圈定可用控件，Escape关闭并恢复入口', async () => {
  const h = focusFixture();
  try {
    await h.p.openPicker(); await h.p.popupChanged({ show: true }); await h.flush();
    assert.equal(h.doc.activeElement, h.search); assert.equal(h.listenerCount(), 2);
    h.confirm.focus(); assert.equal(h.key('Tab').prevented, true); assert.equal(h.doc.activeElement, h.close);
    assert.equal(h.key('Tab', true).prevented, true); assert.equal(h.doc.activeElement, h.confirm);
    h.confirm.disabled = true; h.close.focus(); h.key('Tab', true); assert.equal(h.doc.activeElement, h.search);
    h.outside.focus(); assert.equal(h.doc.activeElement, h.search);
    const escape = h.key('Escape'); assert.equal(escape.prevented, true); assert.equal(escape.stopped, true);
    assert.equal(h.p.opened.value, false); assert.equal(h.doc.activeElement, h.opener); assert.equal(h.listenerCount(), 0);
  } finally { h.p.unmount(); }
});

test('关闭、隐藏、卸载会清理焦点监听，迟到聚焦不回写且不恢复失联入口', async () => {
  const early = focusFixture();
  await early.p.openPicker(); const showing = early.p.popupChanged({ show: true });
  early.p.closePicker(); early.doc.activeElement = early.outside;
  await showing; await early.flush(); assert.equal(early.doc.activeElement, early.outside); assert.equal(early.listenerCount(), 0); early.p.unmount();
  for (const action of ['hide', 'unmount']) {
    const h = focusFixture(); await h.p.openPicker(); await h.p.popupChanged({ show: true }); await h.flush();
    h.p[action](); assert.equal(h.listenerCount(), 0); assert.equal(h.doc.activeElement, h.search);
    h.outside.focus(); assert.equal(h.doc.activeElement, h.outside); h.p.unmount();
  }
  const disconnected = focusFixture(); await disconnected.p.openPicker(); await disconnected.p.popupChanged({ show: true }); await disconnected.flush();
  disconnected.opener.isConnected = false; disconnected.p.closePicker(); assert.equal(disconnected.doc.activeElement, disconnected.search); disconnected.p.unmount();
  const raw = fs.readFileSync(new URL('../src/components/MeetupLocationPicker.vue', import.meta.url), 'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1];
  assert.doesNotMatch(preprocess(raw, 'MP-WEIXIN'), /\bdocument\b|\bwindow\b|\bgetComputedStyle\b|returnFocusTarget/);
});

test('每个地图按钮的Enter/Space与点击接线一致，禁用时入口和编辑操作均被守卫', async () => {
  const template = fs.readFileSync(new URL('../src/components/MeetupLocationPicker.vue', import.meta.url), 'utf8').match(/<template>([\s\S]*?)<\/template>\s*<script setup>/)[1];
  const buttons = template.match(/<button\b[^>]*>/g);
  assert.equal(buttons.length, 8);
  for (const button of buttons) {
    const click = button.match(/@click="([^"]+)"/)[1];
    assert.match(button, /role="button"/); assert.match(button, /:?tabindex=/);
    assert.equal(button.match(/@keydown\.enter\.prevent="([^"]+)"/)[1], click);
    assert.equal(button.match(/@keydown\.space\.prevent="([^"]+)"/)[1], click);
  }
  const p = picker('H5'); p.props.disabled = true; await nextTick(); p.events.length = 0;
  await p.openPicker(); p.clearPoint(); p.ready.value = true; p.opened.value = true; p.keyword.value = '图书馆'; p.draft.value = point; p.pointName.value = point.name;
  p.selectResult(point); p.confirmPoint(); await p.locate(); await p.searchPlaces(); await p.initialize();
  assert.equal(p.events.length, 0); assert.equal(p.canConfirm.value, false); p.unmount();
});
function locatorFixture(options = {}) {
  const callbacks = [], settings = [], centers = []; let mapClick, reverseCalls = 0;
  const sdk = {
    Map: class { on(name, callback) { if (name === 'click') mapClick = callback; } destroy() {} add() {} setZoomAndCenter(zoom, center) { centers.push(center); } },
    Marker: class { setPosition() {} },
    Geocoder: class { getAddress(coordinates, callback) { reverseCalls++; if (options.reverseFails) callback('error', { info: 'FAILED' }); else callback('complete', { regeocode: { formattedAddress: '示例大学南门' } }); } },
    PlaceSearch: class { search(keyword, callback) { callback('complete', { poiList: { pois: [{ name: '搜索到的地点', location: { lng: 116.32, lat: 39.98 } }] } }); } },
    Geolocation: class { constructor(config) { settings.push(config); } getCurrentPosition(callback) { callbacks.push(callback); } },
    convertFrom() { assert.fail('成功转换的位置不能被再次偏移'); }
  };
  const p = picker('H5', { loadAmap: async () => sdk });
  return { p, callbacks, settings, centers, reverseCalls: () => reverseCalls, mapClick: position => mapClick({ lnglat: position }),
    async start() { await p.openPicker(); await p.initialize(); }, flush: () => new Promise(resolve => setImmediate(resolve)) };
}
const sdkHtml5Success = { position: { lng: 116.31, lat: 39.99 }, location_type: 'html5', isConverted: false,
  info: 'SUCCESS', message: 'Get geolocation success.Convert Success.', accuracy: 50 };

test('真实SDK成功形态：转换已成功而isConverted仍false时保留坐标、不二次偏移', async () => {
  const h = locatorFixture(); await h.start(); const locating = h.p.locate();
  h.callbacks[0]('complete', sdkHtml5Success); await locating;
  assert.equal(h.p.draft.value.longitude, 116.31); assert.equal(h.p.draft.value.latitude, 39.99);
  assert.equal(h.p.canConfirm.value, true); assert.equal(h.p.mapError.value, '');
  assert.equal(h.settings[0].needAddress, false); assert.equal(h.reverseCalls(), 1); h.p.confirmPoint();
  assert.equal(h.p.events.at(-1)[1].coordinateSystem, 'GCJ02'); h.p.unmount();
});

test('已取得地图坐标后地址查询失败仍可填写名称确认，不丢弃定位', async () => {
  const h = locatorFixture({ reverseFails: true }); await h.start(); const locating = h.p.locate();
  h.callbacks[0]('complete', sdkHtml5Success); await locating;
  assert.equal(h.p.draft.value.longitude, 116.31); assert.match(h.p.mapError.value, /地址查询/);
  h.p.pointName.value = '自己确认的校门'; assert.equal(h.p.canConfirm.value, true); h.p.unmount();
});

test('定位失败保留具体权限原因，随后搜索/点选仍然可用', async () => {
  const h = locatorFixture(); await h.start(); const locating = h.p.locate();
  h.callbacks[0]('error', { info: 'FAILED', message: 'Geolocation permission denied' }); await locating;
  assert.match(h.p.mapError.value, /权限|授权/); assert.equal(h.p.locating.value, false); assert.equal(h.p.ready.value, true);
  h.p.keyword.value = '大学'; await h.p.searchPlaces(); assert.equal(h.p.results.value.length, 1);
  h.p.selectResult(h.p.results.value[0]); assert.equal(h.p.canConfirm.value, true); assert.equal(h.p.mapError.value, ''); h.p.unmount();
});

test('定位未完成时手动点选立即接管，旧定位结果不能覆盖地点或清掉新定位状态', async () => {
  const h = locatorFixture(); await h.start(); const old = h.p.locate();
  h.mapClick({ lng: 116.32, lat: 39.98 }); await h.flush();
  assert.equal(h.p.locating.value, false); assert.equal(h.p.canConfirm.value, true); assert.equal(h.p.draft.value.longitude, 116.32);
  const newer = h.p.locate(); assert.equal(h.p.locating.value, true); assert.equal(h.callbacks.length, 2);
  h.callbacks[0]('complete', sdkHtml5Success); await old;
  assert.equal(h.p.locating.value, true); assert.equal(h.p.draft.value.longitude, 116.32);
  h.callbacks[1]('error', { info: 'TIMEOUT' }); await newer; assert.equal(h.p.locating.value, false); h.p.unmount();
});

test('定位期间关闭重开，旧回调不能影响当前抽屉', async () => {
  const h = locatorFixture(); await h.start(); const old = h.p.locate();
  h.p.closePicker(); await h.start(); const newer = h.p.locate();
  h.callbacks[0]('complete', sdkHtml5Success); await old;
  assert.equal(h.p.draft.value, null); assert.equal(h.p.locating.value, true);
  h.callbacks[1]('complete', sdkHtml5Success); await newer; assert.equal(h.p.draft.value.longitude, 116.31); h.p.unmount();
});

test('定位期间选搜索结果不用等待定位超时，IP结果不会伪装精确位置', async () => {
  const h = locatorFixture(); await h.start(); const locating = h.p.locate();
  h.p.selectResult(point); assert.equal(h.p.canConfirm.value, true); assert.equal(h.p.locating.value, false);
  h.callbacks[0]('complete', { ...sdkHtml5Success, location_type: 'ipcity', isConverted: true }); await locating;
  assert.equal(h.p.draft.value.longitude, point.longitude);
  const second = h.p.locate(); h.callbacks[1]('complete', { ...sdkHtml5Success, location_type: 'ip', isConverted: true }); await second;
  assert.equal(h.p.draft.value.longitude, point.longitude); assert.match(h.p.mapError.value, /大致|区域|精确|范围/); h.p.unmount();
});