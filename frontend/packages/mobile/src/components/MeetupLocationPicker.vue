<template>
  <view class="meetup-location-picker">
    <view class="location-entry">
      <button class="map-entry-button" role="button" :tabindex="disabled || nativePicking ? -1 : 0" :aria-disabled="disabled || nativePicking" aria-haspopup="dialog" :aria-expanded="opened || nativePicking" :disabled="disabled || nativePicking" :loading="nativePicking" @click="openPicker" @keydown.enter.prevent="openPicker" @keydown.space.prevent="openPicker"><uni-icons type="map" size="19" color="var(--brand-accent-ink)"/><text>{{ savedPoint ? '重新选点' : '地图选点 / 定位' }}</text><uni-icons type="right" size="13" color="var(--brand-accent-ink)"/></button>
      <button v-if="savedPoint" class="clear-point" role="button" :tabindex="disabled || nativePicking ? -1 : 0" :aria-disabled="disabled || nativePicking" :disabled="disabled || nativePicking" @click="clearPoint" @keydown.enter.prevent="clearPoint" @keydown.space.prevent="clearPoint">取消标注</button>
    </view>
    <view v-if="savedPoint" class="saved-point"><uni-icons type="location-filled" size="15" color="var(--brand-accent-ink)"/><text>{{ savedPoint.address || savedPoint.name }}</text></view>
    
    <text v-if="entryError" class="location-error" role="alert">{{ entryError }}</text>
    <!-- #ifdef H5 -->
    <uni-popup ref="popup" type="bottom" :safe-area="false" :is-mask-click="false" background-color="transparent" @change="popupChanged">
      <view ref="mapSheet" class="location-sheet" role="dialog" aria-modal="true" :aria-labelledby="mapId + '-title'" tabindex="-1">
        <view class="sheet-heading"><view><text :id="mapId + '-title'" class="sheet-title">在哪里见面</text></view><button class="close-map" role="button" tabindex="0" aria-label="关闭地图" @click="closePicker" @keydown.enter.prevent="closePicker" @keydown.space.prevent="closePicker"><uni-icons type="closeempty" size="23" color="var(--brand-muted)"/></button></view>
        <view class="map-search"><uni-easyinput primary-color="var(--brand-accent)" v-model="keyword" prefix-icon="search" :maxlength="80" placeholder="输入学校、校门、图书馆" :disabled="disabled" confirm-type="search" @confirm="searchPlaces"/><button class="search-button" role="button" :tabindex="disabled || !ready || searching || !keyword.trim() ? -1 : 0" :aria-disabled="disabled || !ready || searching || !keyword.trim()" :disabled="disabled || !ready || searching || !keyword.trim()" :loading="searching" @click="searchPlaces" @keydown.enter.prevent="searchPlaces" @keydown.space.prevent="searchPlaces">搜索</button></view>
        <view class="map-area"><view v-if="opened" :id="mapId" class="map-canvas"/><view v-if="initializing || !ready" class="map-state"><uni-icons :type="initializing ? 'spinner-cycle' : 'map'" size="28" color="var(--brand-accent-ink)"/><text>{{ initializing ? '地图加载中…' : (mapError || '地图暂不可用') }}</text><button v-if="!initializing" role="button" :tabindex="disabled ? -1 : 0" :aria-disabled="disabled" :disabled="disabled" @click="initializeMap" @keydown.enter.prevent="initializeMap" @keydown.space.prevent="initializeMap">重新加载</button></view><button v-if="ready" class="locate-button" role="button" :tabindex="disabled || locating ? -1 : 0" :aria-disabled="disabled || locating" :disabled="disabled || locating" :loading="locating" @click="locate" @keydown.enter.prevent="locate" @keydown.space.prevent="locate"><uni-icons v-if="!locating" type="location" size="18" color="var(--brand-ink)"/><text>{{ locating ? '正在定位…' : '定位到我' }}</text></button></view>
        <text v-if="mapError && ready" class="location-error map-message" role="alert">{{ mapError }}</text>
        <scroll-view v-if="results.length || searched" scroll-y class="search-results"><text v-if="searched && !results.length" class="no-results">没有找到地点，试试完整校名，或在地图上选点。</text><button v-for="(result,index) in results" :key="index" class="search-result" role="button" :tabindex="disabled || !ready ? -1 : 0" :aria-disabled="disabled || !ready" :disabled="disabled || !ready" @click="selectResult(result)" @keydown.enter.prevent="selectResult(result)" @keydown.space.prevent="selectResult(result)"><uni-icons type="location" size="18" color="var(--brand-accent-ink)"/><view class="result-copy"><text class="result-name">{{ result.name }}</text><text class="result-address">{{ result.address || '点击查看地图位置' }}</text></view><uni-icons type="right" size="12" color="var(--brand-muted)"/></button></scroll-view>
        <view class="selected-area"><template v-if="draft"><view class="selected-label"><uni-icons type="location-filled" size="17" color="var(--brand-accent-ink)"/><text>{{ resolving ? '正在查询地址…' : '已选位置' }}</text></view><uni-easyinput primary-color="var(--brand-accent)" v-model="pointName" :maxlength="80" placeholder="给见面地点起个名字，例如：图书馆南门"/><text class="selected-address">{{ draft.address || '已选位置' }}</text></template><text v-else class="location-hint">点击地图选择地点</text></view>
        <view class="sheet-footer"><button class="use-point" role="button" :tabindex="canConfirm ? 0 : -1" :aria-disabled="!canConfirm" :disabled="!canConfirm" @click="confirmPoint" @keydown.enter.prevent="confirmPoint" @keydown.space.prevent="confirmPoint">确认这个地点</button></view>
      </view>
    </uni-popup>
    <!-- #endif -->
  </view>
</template>
<script setup>
import { ref, computed, nextTick, watch, onBeforeUnmount } from 'vue';
import { onHide } from '@dcloudio/uni-app';
import { request, API_BASE } from '../lib/api';
import { normalizeMeetupLocation, locationFailure } from '../lib/meetup-location.mjs';
// #ifdef H5
import { loadAmap, amapRequest, resolveAmapPosition } from '../lib/amap-web.mjs';
// #endif

const props = defineProps({ modelValue: { type: Object, default: null }, disabled: Boolean });
const emit = defineEmits(['update:modelValue', 'native-picking']);
const savedPoint = computed(() => normalizeMeetupLocation(props.modelValue));
const popup = ref(null), opened = ref(false), nativePicking = ref(false), entryError = ref(''), mapSheet = ref(null);
const keyword = ref(''), pointName = ref(''), draft = ref(null), results = ref([]), searched = ref(false);
const initializing = ref(false), ready = ref(false), searching = ref(false), locating = ref(false), resolving = ref(false), mapError = ref('');
const canConfirm = computed(() => !props.disabled && !initializing.value && !resolving.value && !locating.value && !!normalizeMeetupLocation({ ...draft.value, name: pointName.value }));
const mapId = 'meetup-map-' + Math.random().toString(36).slice(2);
let alive = true, generation = 0, selectionVersion = 0, searchVersion = 0, nativeVersion = 0, locateVersion = 0;
let sdk, map, marker, geocoder, searcher;
const current = token => alive && opened.value && token === generation && !props.disabled;

function clearPoint() { if (!props.disabled && !nativePicking.value) emit('update:modelValue', null); }
async function openPicker() {
  if (props.disabled || nativePicking.value || opened.value) return;
  entryError.value = '';
  // #ifdef H5
  opened.value = true; draft.value = savedPoint.value; pointName.value = savedPoint.value?.name || '';
  keyword.value = ''; results.value = []; searched.value = false; mapError.value = '';
  popup.value?.open();
  return;
  // #endif
  // #ifndef H5
  const token = ++nativeVersion;
  nativePicking.value = true; emit('native-picking', true);
  try {
    const existing = savedPoint.value;
    const result = await new Promise((resolve, reject) => uni.chooseLocation({
      ...(existing ? { latitude: existing.latitude, longitude: existing.longitude } : {}), success: resolve, fail: reject
    }));
    if (!alive || token !== nativeVersion || props.disabled) return;
    const point = normalizeMeetupLocation({ ...result, coordinateSystem: 'GCJ02' });
    if (!point) throw new Error('所选地点信息不完整，请重新选择。');
    emit('update:modelValue', point);
  } catch (error) {
    if (alive && token === nativeVersion && !/^chooseLocation:fail cancel$/i.test(String(error?.errMsg || '').trim())) entryError.value = locationFailure(error);
  } finally {
    if (alive && token === nativeVersion) { nativePicking.value = false; emit('native-picking', false); }
  }
  // #endif
}
function stopLocating() { locateVersion++; locating.value = false; }
function destroyMap() {
  stopLocating();
  generation++; selectionVersion++; searchVersion++;
  map?.destroy(); map = marker = geocoder = searcher = null;
  ready.value = false; initializing.value = false; searching.value = false; locating.value = false; resolving.value = false;
}
function closePicker(restoreFocus = true) {
  opened.value = false; destroyMap();
  // #ifdef H5
  stopFocus(restoreFocus !== false);
  // #endif
  popup.value?.close();
}
async function popupChanged(event) {
  if (!event.show) {
    if (opened.value) { opened.value = false; destroyMap(); }
    // #ifdef H5
    stopFocus();
    // #endif
    return;
  }
  // #ifdef H5
  startFocus();
  await nextTick();
  if (alive && opened.value) initializeMap();
  // #endif
}
// #ifdef H5
let returnFocusTarget = null, focusEpoch = 0;
const focusableSelector = 'button,[href],input,select,textarea,[tabindex],[contenteditable="true"]';
function sheetElement() { return mapSheet.value?.$el || mapSheet.value; }
function focusElement(element, preventScroll = true) {
  if (element?.isConnected && typeof element.focus === 'function' && !element.hasAttribute('disabled') && element.getAttribute('aria-disabled') !== 'true') element.focus({ preventScroll });
}
function sheetControls(sheet) {
  return Array.from(sheet.querySelectorAll(focusableSelector)).filter(element =>
    element.tabIndex >= 0 && !element.hasAttribute('disabled') && element.getAttribute('aria-disabled') !== 'true'
    && !element.closest('[inert]') && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden');
}
function focusSearch() {
  const sheet = sheetElement();
  if (!sheet?.isConnected) return;
  const controls = sheetControls(sheet), search = sheet.querySelector('.map-search input');
  focusElement(controls.includes(search) ? search : controls[0] || sheet);
}
function trapFocus(event) {
  if (!opened.value) return;
  if (event.key === 'Escape' || event.key === 'Esc') {
    event.preventDefault(); event.stopPropagation(); closePicker(); return;
  }
  if (event.key !== 'Tab') return;
  const sheet = sheetElement();
  if (!sheet?.isConnected) return;
  const controls = sheetControls(sheet), index = controls.indexOf(document.activeElement);
  if (!controls.length) { event.preventDefault(); focusElement(sheet); return; }
  if (index < 0 || (event.shiftKey && index === 0) || (!event.shiftKey && index === controls.length - 1)) {
    event.preventDefault(); focusElement(event.shiftKey ? controls[controls.length - 1] : controls[0], false);
  }
}
function keepFocusInside(event) {
  const sheet = sheetElement();
  if (opened.value && sheet?.isConnected && !sheet.contains(event.target)) focusSearch();
}
function stopFocus(restore = true) {
  focusEpoch++;
  if (typeof document !== 'undefined') {
    document.removeEventListener('keydown', trapFocus, true);
    document.removeEventListener('focusin', keepFocusInside, true);
  }
  const target = returnFocusTarget; returnFocusTarget = null;
  if (restore) focusElement(target);
}
async function startFocus() {
  if (typeof document === 'undefined') return;
  stopFocus(false); returnFocusTarget = document.activeElement;
  const version = ++focusEpoch;
  document.addEventListener('keydown', trapFocus, true);
  document.addEventListener('focusin', keepFocusInside, true);
  // uni-popup first mounts its transition, then renders the input beneath it.
  await nextTick(); await nextTick();
  if (alive && opened.value && version === focusEpoch) focusSearch();
}
async function initializeMap() {
  if (!opened.value || !alive || props.disabled || initializing.value) return;
  destroyMap();
  const token = generation;
  initializing.value = true; mapError.value = '';
  try {
    const config = await request('/maps/amap/config');
    if (!current(token)) return;
    sdk = await loadAmap(config, API_BASE);
    if (!current(token)) return;
    await nextTick();
    if (!current(token)) return;
    const point = draft.value;
    map = new sdk.Map(mapId, { viewMode: '2D', zoom: point ? 17 : 12, ...(point ? { center: [point.longitude, point.latitude] } : {}) });
    geocoder = new sdk.Geocoder({ extensions: 'base' });
    searcher = new sdk.PlaceSearch({ pageSize: 8, pageIndex: 1, extensions: 'base' });
    map.on('click', event => { if (current(token) && event.lnglat) selectCoordinate(event.lnglat); });
    ready.value = true;
    if (point) showMarker(point);
  } catch (error) { if (current(token)) mapError.value = error.message || '地图加载失败，请重试。'; }
  finally { if (current(token)) initializing.value = false; }
}
function fromPosition(position, name = '地图选定位置', address = '') {
  return normalizeMeetupLocation({ name: String(name).slice(0, 80), address: String(address).slice(0, 255), longitude: position?.getLng?.() ?? position?.lng, latitude: position?.getLat?.() ?? position?.lat, coordinateSystem: 'GCJ02' });
}
function showMarker(point) {
  if (!map || !point) return;
  if (!marker) { marker = new sdk.Marker({ position: [point.longitude, point.latitude] }); map.add(marker); }
  else marker.setPosition([point.longitude, point.latitude]);
  map.setZoomAndCenter(17, [point.longitude, point.latitude]);
}
async function selectCoordinate(position) {
  if (!ready.value || props.disabled) return;
  const point = fromPosition(position);
  stopLocating();
  if (!point) return;
  const token = generation, version = ++selectionVersion;
  draft.value = point; pointName.value = point.name; resolving.value = true; mapError.value = ''; showMarker(point);
  try {
    const response = await amapRequest(callback => geocoder.getAddress([point.longitude, point.latitude], callback));
    if (!current(token) || version !== selectionVersion) return;
    const address = String(response?.regeocode?.formattedAddress || '').slice(0, 255);
    draft.value = { ...point, address };
    if (pointName.value === point.name && address) pointName.value = address.slice(0, 80);
  } catch (error) { if (current(token) && version === selectionVersion) mapError.value = '地址查询暂不可用，坐标已选定，请填写清楚的见面地点名称。'; }
  finally { if (current(token) && version === selectionVersion) resolving.value = false; }
}
async function searchPlaces() {
  if (!ready.value || searching.value || props.disabled || !keyword.value.trim()) return;
  const token = generation, version = ++searchVersion;
  searching.value = true; searched.value = false; mapError.value = ''; results.value = [];
  try {
    const response = await amapRequest(callback => searcher.search(keyword.value.trim(), callback));
    if (!current(token) || version !== searchVersion) return;
    results.value = (response?.poiList?.pois || []).map(poi => fromPosition(poi.location, poi.name, [poi.pname, poi.cityname, poi.adname, typeof poi.address === 'string' ? poi.address : ''].filter(Boolean).join(''))).filter(Boolean);
    searched.value = true;
  } catch (error) { if (current(token) && version === searchVersion) mapError.value = locationFailure(error, 'search'); }
  finally { if (current(token) && version === searchVersion) searching.value = false; }
}
function selectResult(point) {
  if (props.disabled || !ready.value) return;
  stopLocating(); selectionVersion++; resolving.value = false;
  draft.value = point; pointName.value = point.name; results.value = []; searched.value = false; mapError.value = ''; showMarker(point);
}
async function locate() {
  if (!ready.value || locating.value || props.disabled) return;
  const token = generation, version = ++selectionVersion, requestVersion = ++locateVersion;
  const isLatest = () => current(token) && version === selectionVersion && requestVersion === locateVersion;
  locating.value = true; resolving.value = false; mapError.value = '';
  try {
    if (typeof window !== 'undefined' && window.isSecureContext === false) throw Object.assign(new Error('当前页面不是安全上下文'), { code: 'INSECURE_CONTEXT' });
    // Address lookup is independent: a slow/failed address service must not discard a valid position.
    const locator = new sdk.Geolocation({ enableHighAccuracy: true, timeout: 10000, maximumAge: 30000, convert: true, noIpLocate: 3, getCityWhenFail: false, needAddress: false, showButton: false, showMarker: false, showCircle: false, panToLocation: false });
    const response = await amapRequest(callback => locator.getCurrentPosition(callback), 20000);
    if (!isLatest()) return;
    // Some SDK versions keep isConverted=false after a successful conversion; inspect its actual outcome.
    const position = await resolveAmapPosition(sdk, response);
    if (!isLatest()) return;
    await selectCoordinate(position);
  } catch (error) { if (isLatest()) mapError.value = locationFailure(error); }
  finally { if (current(token) && requestVersion === locateVersion) locating.value = false; }
}
// #endif
function confirmPoint() {
  if (!canConfirm.value || !alive || !opened.value) return;
  const point = normalizeMeetupLocation({ ...draft.value, name: pointName.value });
  if (!point) return;
  emit('update:modelValue', point); closePicker();
}
watch(keyword, () => { searchVersion++; searching.value = false; results.value = []; searched.value = false; }, { flush: 'sync' });
watch(() => props.disabled, value => { if (value) { nativeVersion++; nativePicking.value = false; emit('native-picking', false); closePicker(false); } });
onHide(() => { if (!nativePicking.value) closePicker(false); });
onBeforeUnmount(() => {
  alive = false; nativeVersion++; opened.value = false; destroyMap();
  // #ifdef H5
  stopFocus(false);
  // #endif
});
</script>
<style scoped>
.meetup-location-picker{margin-top:10px}.location-entry{display:flex;align-items:center;gap:8px}.map-entry-button{margin:0;display:flex;align-items:center;justify-content:center;gap:8px;min-height:42px;padding:0 14px;background:var(--brand-fill);border:1px solid var(--brand-accent-line);border-radius:12px;font-size:13px;font-weight:600;color:var(--brand-accent-ink);line-height:1.3}.map-entry-button::after,.clear-point::after,.close-map::after,.search-button::after,.locate-button::after,.search-result::after,.use-point::after{border:0}.clear-point{margin:0;padding:8px;font-size:12px;color:var(--brand-muted);background:transparent;line-height:1.5}.saved-point{display:flex;gap:5px;align-items:flex-start;margin-top:8px;color:var(--brand-accent-ink);font-size:12px;line-height:1.6}.saved-point text{min-width:0;overflow-wrap:anywhere}.location-hint{display:block;color:var(--brand-muted);font-size:12px;line-height:1.65;margin-top:7px}.location-error{display:block;color:var(--brand-danger);font-size:12px;line-height:1.6;margin-top:8px}.location-sheet{box-sizing:border-box;background:var(--brand-paper);border-radius:22px 22px 0 0;padding:18px 16px calc(14px + env(safe-area-inset-bottom));max-height:92vh;overflow-y:auto;max-width:680px;width:100vw;margin:0 auto}.sheet-heading{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:14px}.sheet-title{font-size:20px;font-weight:700;color:var(--brand-ink);display:block}.close-map{margin:0 0 0 8px;flex:none;width:36px;height:36px;line-height:36px;padding:0;border-radius:50%;background:var(--brand-canvas)}.map-search{display:flex;gap:8px;margin-bottom:12px}.map-search :deep(.uni-easyinput){min-width:0;flex:1}.search-button{margin:0;padding:0 16px;border-radius:10px;line-height:37px;font-size:13px;font-weight:600;background:var(--brand-accent);color:var(--brand-paper);flex:none}.map-area{position:relative;height:29vh;min-height:190px;max-height:310px;border-radius:14px;overflow:hidden;background:var(--brand-fill)}.map-canvas{height:100%;width:100%}.map-state{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;font-size:13px;color:var(--brand-accent-ink);text-align:center;background:var(--brand-fill)}.map-state button{font-size:12px;background:var(--brand-paper);line-height:34px}.locate-button{position:absolute;right:10px;bottom:30px;background:var(--brand-paper);padding:0 10px;height:36px;line-height:36px;display:flex;align-items:center;gap:5px;font-size:12px;border-radius:10px;box-shadow:0 2px 10px rgba(var(--brand-ink-rgb), 0.133)}.map-message{margin-top:8px}.search-results{max-height:170px;margin-top:8px}.search-result{display:flex;align-items:center;width:100%;text-align:left;gap:10px;background:var(--brand-paper);padding:10px 3px;line-height:1.5;border-bottom:1px solid var(--brand-line);border-radius:0}.result-copy{flex:1;min-width:0}.result-name{display:block;font-size:13px;color:var(--brand-ink);overflow-wrap:anywhere}.result-address{display:block;font-size:11px;color:var(--brand-muted);margin-top:2px;overflow-wrap:anywhere}.no-results{display:block;padding:14px 5px;font-size:12px;color:var(--brand-muted);line-height:1.6}.selected-area{padding-top:12px}.selected-label{display:flex;align-items:center;gap:5px;font-size:12px;color:var(--brand-accent-ink);margin-bottom:8px}.selected-address{display:block;margin-top:6px;font-size:11px;line-height:1.6;color:var(--brand-muted);overflow-wrap:anywhere}.sheet-footer{margin-top:14px}.use-point{margin:0;line-height:44px;width:100%;background:var(--brand-accent);font-size:15px;font-weight:700;border-radius:13px;color:var(--brand-paper)}.use-point[disabled],.search-button[disabled]{background:var(--brand-fill);color:var(--brand-muted)}.sheet-footer>text{display:block;text-align:center;font-size:10px;line-height:1.5;color:var(--brand-muted);margin-top:8px}@media(max-width:360px){.location-sheet{padding-left:12px;padding-right:12px}.sheet-title{font-size:18px}.search-button{padding:0 12px}}
/* #ifdef H5 */
.meetup-location-picker [role="button"]:focus-visible{outline:2px solid var(--brand-accent);outline-offset:3px}
.location-sheet:focus-visible{outline:2px solid var(--brand-accent);outline-offset:-4px}
/* #endif */
</style>
