// All persisted meeting coordinates use GCJ-02; a text-only address is never geocoded implicitly.
function coordinate(value, limit) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}
export function normalizeMeetupLocation(value) {
  if (!value || typeof value !== 'object') return null;
  const latitude = coordinate(value.latitude ?? value.meetupLatitude, 90);
  const longitude = coordinate(value.longitude ?? value.meetupLongitude, 180);
  const coordinateSystem = value.coordinateSystem ?? value.meetupCoordinateSystem;
  const name = String(value.name ?? value.meetupPlace ?? '').trim();
  const address = String(value.address ?? value.meetupAddress ?? '').trim();
  if (latitude === null || longitude === null || coordinateSystem !== 'GCJ02' || !name || name.length > 80 || address.length > 255) return null;
  return { name, address, latitude, longitude, coordinateSystem: 'GCJ02' };
}
export function meetupLocationPayload(value) {
  const point = normalizeMeetupLocation(value);
  return point ? { meetupAddress: point.address, meetupLatitude: point.latitude, meetupLongitude: point.longitude, meetupCoordinateSystem: point.coordinateSystem } : {};
}
export const navigationAvailable = value => !!normalizeMeetupLocation(value);
export function meetupNavigationUrl(value) {
  const point = normalizeMeetupLocation(value);
  if (!point) throw new Error('这个预约尚未标注地图位置，请先与对方确认见面地点。');
  return 'https://uri.amap.com/navigation?to=' + encodeURIComponent(`${point.longitude},${point.latitude},${point.name}`) + '&mode=walk&coordinate=gaode&src=campus_market&callnative=1';
}
export async function navigateToMeetup(value) {
  const point = normalizeMeetupLocation(value);
  if (!point) throw new Error('这个预约尚未标注地图位置，请先与对方确认见面地点。');
  // #ifdef H5
  if (typeof window !== 'undefined') {
    window.location.assign(meetupNavigationUrl(point));
    return;
  }
  // #endif
  return new Promise((resolve, reject) => uni.openLocation({
    latitude: point.latitude, longitude: point.longitude, name: point.name, address: point.address, scale: 17,
    success: resolve, fail: () => reject(new Error('暂时无法打开地图，请重试或复制地点到地图中搜索。'))
  }));
}
export function locationFailure(error, action = 'location') {
  const values = typeof error === 'string' ? [error] : [
    error?.info, error?.providerMessage, error?.originMessage,
    error?.code, error?.message, error?.errMsg, error?.name
  ];
  // Only classify known fields. Never include provider text in the displayed message.
  const detail = values.filter(value => typeof value === 'string' || typeof value === 'number')
    .map(String).join(' ').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').toLowerCase();
  const search = action === 'search';
  const say = (location, searchMessage) => search ? searchMessage : location;
  // A bare numeric service code is not evidence of a browser permission denial.
  const nativeCode = error?.name === 'GeolocationPositionError' ? Number(error.code) : null;

  if (/insecure(?: context| origin)?|non secure (?:context|origin)|unsafe context|secure (?:context|origin)s? (?:are |is )?(?:required|needed)|(?:requires?|only|use) (?:a )?secure (?:context|origin)s?|https only|(?:requires?|use|using|over) https|https (?:is )?required|不安全(?:的)?(?:上下文|环境|来源)|需要.{0,8}https/i.test(detail)) {
    return say('当前页面不满足安全定位条件，请通过 HTTPS 打开后重试，或搜索地点后手动选点。', '当前页面不满足安全访问条件，请通过 HTTPS 打开后搜索，或先手动填写见面地点。');
  }
  if (nativeCode === 1 || /\b(?:permission|permissions|geolocation|location|user) (?:was |is |has been |were |request |request was |access |access was )?(?:denied|deny|denial)\b|\bauth (?:deny|denied)\b|\b(?:denied|deny) (?:geolocation|location|permission|permissions)\b|(?:用户|定位|位置|权限|授权).{0,12}拒绝|拒绝.{0,12}(?:定位|位置|权限|授权)/i.test(detail)) {
    return say('浏览器或系统拒绝了定位请求，请检查定位权限设置，或搜索地点后手动选点。', '地点搜索请求被拒绝，请检查浏览器或服务访问权限，或直接在地图上选点。');
  }
  if (/invalid user (?:key|scode|domain|signature|code)|userkey plat nomatch|userkey not exist|invalid key|key type mismatch|invalid js security code/i.test(detail)) {
    return say('地图服务配置异常，请联系管理员检查高德 Key、应用类型、域名与安全配置；也可先手动填写见面地点。', '地点搜索服务配置异常，请联系管理员检查高德 Key、应用类型、域名与安全配置；也可先手动填写见面地点。');
  }
  if (/query over limit|qps.{0,25}limit|access too frequent|quota exceeded|额度.{0,8}(?:不足|耗尽|超限)/i.test(detail)) {
    return say('地图服务当前请求受限，请稍后重试，或先手动填写见面地点。', '地点搜索请求过于频繁或额度不足，请稍后重试，或直接在地图上选点。');
  }
  if (/service not available|service unavailable/i.test(detail)) {
    return say('地图服务暂不可用，请稍后重试；如持续失败，请联系管理员检查服务配置。', '地点搜索服务暂不可用，请稍后重试或在地图上选点；如持续失败，请联系管理员检查服务配置。');
  }
  if (/coordinate conversion failed/i.test(detail)) {
    return say('定位结果转换为地图坐标失败，尚未用于预约。请重试定位，或在地图上重新选点。', '搜索结果转换为地图坐标失败，尚未用于预约。请重新搜索，或直接在地图上选点。');
  }
  if (/coordinate unverified/i.test(detail)) {
    return say('无法确认定位结果的坐标系，尚未用于预约。请重试定位，或在地图上重新选点。', '无法确认搜索结果的坐标系，尚未用于预约。请重新搜索，或直接在地图上选点。');
  }
  if (/approximate location|only ip location|ip location only/i.test(detail)) {
    return say('目前只获得城市或 IP 范围，不能作为准确见面地点。请搜索地标或在地图上手动选点。', '搜索结果仅能确定大致区域，请补充学校或地标名称，或直接在地图上选点。');
  }
  if (/geolocation (?:is |api is )?(?:unsupported|not supported|not support)|(?:unsupported|not supported) geolocation|geolocation unavailable api|location unsupported|\bnot supported\b|\bunsupported\b|\bnotsupportederror\b|定位.{0,8}不支持|不支持.{0,8}定位/i.test(detail)) {
    return say('当前环境不支持定位，请尝试支持定位的浏览器，或直接搜索地点后手动选点。', '当前环境不支持地点搜索，请尝试其他浏览器，或直接在地图上选点。');
  }
  if (nativeCode === 3 || /timeout|time out|timed out|超时/i.test(detail)) {
    return say('定位超时，请重试；也可以直接搜索学校或在地图上选点。', '地点搜索超时，请重试或换个关键词，也可以直接在地图上选点。');
  }
  if (nativeCode === 2 || /position unavailable|location unavailable|位置.{0,8}(?:不可用|无法获取)/i.test(detail)) {
    return say('暂时没有取得可用的位置，请稍后重试，或搜索地标后手动选点。', '暂时没有取得可用的地点搜索结果，请重试、补充关键词，或直接在地图上选点。');
  }
  return say('暂时无法获取位置，请重试，或搜索地点后手动选点。', '地点搜索暂时失败，请稍后重试、换个关键词，或直接在地图上选点。');
}

