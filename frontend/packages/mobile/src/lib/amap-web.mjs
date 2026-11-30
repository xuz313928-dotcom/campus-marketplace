let loading;
let loadedKey;

// Only the public JS API key is sent to the browser. jscode is injected by our backend proxy.
export function loadAmap(config, apiBase) {
  if (!config?.enabled || !config?.webKey) return Promise.reject(new Error('地图服务尚未配置，可先手动填写见面地点。'));
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.reject(new Error('当前环境不支持网页地图。'));
  if (loadedKey && loadedKey !== config.webKey) return Promise.reject(new Error('地图配置已更新，请刷新页面后重试。'));
  if (loading) return loading;
  const base = new URL(apiBase.replace(/\/$/, '') + '/maps/amap/_AMapService', window.location.href);
  if (!['http:', 'https:'].includes(base.protocol)) return Promise.reject(new Error('地图代理地址配置无效。'));
  window._AMapSecurityConfig = { serviceHost: base.href };
  loadedKey = config.webKey;
  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    let settled = false;
    const finish = error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      script.onload = script.onerror = null;
      if (error) { script.remove(); loadedKey = undefined; reject(error); }
      else resolve(window.AMap);
    };
    const timer = setTimeout(() => finish(new Error('地图加载超时，请检查网络后重试。')), 20000);
    script.src = 'https://webapi.amap.com/maps?v=2.0&key=' + encodeURIComponent(config.webKey) + '&plugin=AMap.PlaceSearch,AMap.Geocoder,AMap.Geolocation';
    script.async = true;
    script.referrerPolicy = 'strict-origin-when-cross-origin';
    script.onerror = () => finish(new Error('地图加载失败，请检查网络后重试。'));
    script.onload = () => finish(window.AMap?.Map && window.AMap?.PlaceSearch && window.AMap?.Geocoder && window.AMap?.Geolocation ? null : new Error('地图组件加载不完整，请刷新后重试。'));
    document.head.appendChild(script);
  });
  loading.catch(() => { loading = undefined; });
  return loading;
}

// Keep useful provider diagnostics without retaining request URLs, credentials or positions.
function diagnosticText(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/https?:\/\/[^\s"'<>]+/gi, address => {
      try { return new URL(address).origin; } catch { return '[服务地址]'; }
    })
    .replace(/\bBearer\s+[^\s;,]+/gi, 'Bearer [已隐藏]')
    .replace(/\b(?:key|jscode|securityJsCode|token|access_token|authorization|cookie|lat(?:itude)?|lng|lon(?:gitude)?|locations?|coords?)\b["']?\s*[:=]\s*["']?[^\s;,&}"']+/gi, '[敏感参数已隐藏]')
    .replace(/-?\d{1,3}\.\d+\s*,\s*-?\d{1,3}\.\d+/g, '[坐标已隐藏]')
    .slice(0, 1024).trim();
}

function serviceError(result) {
  const info = diagnosticText(result?.info);
  const providerMessage = diagnosticText(typeof result === 'string' ? result : result?.providerMessage || result?.message || result?.errMsg);
  const originMessage = diagnosticText(result?.originMessage);
  const error = new Error(info || providerMessage || originMessage || '地图服务暂不可用');
  error.info = info;
  error.providerMessage = providerMessage;
  error.originMessage = originMessage;
  error.code = typeof result?.code === 'number' && Number.isFinite(result.code)
    ? result.code : diagnosticText(result?.code) || info || 'AMAP_SERVICE_ERROR';
  return error;
}

// A timeout also covers SDK failures that never invoke their callback.
export function amapRequest(invoke, timeout = 15000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => complete(serviceError({ code: 'TIME_OUT', message: '地图服务超时' })), timeout);
    function complete(error, result) {
      if (settled) return;
      settled = true; clearTimeout(timer);
      error ? reject(error) : resolve(result);
    }
    try {
      invoke((status, result) => status === 'complete' ? complete(null, result)
        : status === 'no_data' ? complete(null, null) : complete(serviceError(result)));
    } catch (error) { complete(serviceError(error)); }
  });
}

function positionValue(position) {
  try {
    const lng = typeof position?.getLng === 'function' ? position.getLng() : position?.lng;
    const lat = typeof position?.getLat === 'function' ? position.getLat() : position?.lat;
    return Number.isFinite(lng) && Number.isFinite(lat) && lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90
      ? { lng, lat } : null;
  } catch { return null; }
}

function positionError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

// Only Geolocation results use this helper: map clicks and PlaceSearch are already GCJ-02.
export async function resolveAmapPosition(sdk, response) {
  const source = typeof response?.location_type === 'string' ? response.location_type.trim().toLowerCase() : '';
  if (source === 'ip' || source === 'ipcity') {
    throw positionError('APPROXIMATE_LOCATION', '当前只获得大致位置，请搜索或点选见面地点。');
  }
  const point = positionValue(response?.position);
  if (!point) throw positionError('COORDINATE_UNVERIFIED', '定位坐标尚未确认，请重新定位或搜索地点。');
  const message = typeof response?.message === 'string' ? response.message : '';
  // JSAPI 2 may keep isConverted=false after successful conversion. Never offset it twice.
  if (response.isConverted === true || response.isConverted === 1
    || message.includes('Convert Success.') || message.includes('No need convert.')) return point;

  const rawPosition = (response.isConverted === false || response.isConverted === 0)
    && (message.includes('Convert failed.') || message.includes('Convert request failed.'));
  if (!rawPosition) throw positionError('COORDINATE_UNVERIFIED', '定位坐标尚未确认，请重新定位或搜索地点。');

  try {
    if (typeof sdk?.convertFrom !== 'function') throw new Error('Conversion unavailable');
    // Retry only when the SDK explicitly reported that the original browser coordinate was not converted.
    const result = await amapRequest(callback => sdk.convertFrom([point.lng, point.lat], 'gps', callback));
    const converted = Array.isArray(result?.locations) ? positionValue(result.locations[0]) : null;
    const successfulInfo = result?.info == null || ['ok', 'success'].includes(String(result.info).toLowerCase());
    if (!converted || !successfulInfo) throw new Error('Invalid conversion result');
    return converted;
  } catch {
    throw positionError('COORDINATE_CONVERSION_FAILED', '定位坐标转换失败，请重试或搜索地点。');
  }
}
