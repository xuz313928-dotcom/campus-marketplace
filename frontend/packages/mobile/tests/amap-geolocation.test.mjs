import test from 'node:test';
import assert from 'node:assert/strict';
import { amapRequest, resolveAmapPosition } from '../src/lib/amap-web.mjs';

// Public example coordinates only; no device position or application credentials.
const raw = { lng: 116.3, lat: 39.9 };
const converted = { lng: 116.306, lat: 39.901 };
const sdkPosition = value => ({ getLng: () => value.lng, getLat: () => value.lat });
const rejectCode = code => error => error instanceof Error && error.code === code;
const noConversion = { convertFrom() { assert.fail('已转换或未核实的坐标不能再次偏移'); } };

test('SDK 已成功转换却保留 false 标记时，使用成功证据原样返回坐标', async () => {
  const response = { location_type: 'html5', isConverted: false, position: sdkPosition(converted), message: 'Get geolocation success.Convert Success.Get address success.' };
  assert.deepEqual(await resolveAmapPosition(noConversion, response), converted);
  assert.equal(response.isConverted, false);
  assert.deepEqual(await resolveAmapPosition(noConversion, { ...response, isConverted: 0 }), converted);
});

test('明确已转换标记 true 和 1 均不重复偏移', async () => {
  for (const isConverted of [true, 1]) {
    assert.deepEqual(await resolveAmapPosition(noConversion, { position: converted, isConverted, location_type: 'h5' }), converted);
  }
});

test('SDK 明确表示无需转换时保留原始合法位置', async () => {
  assert.deepEqual(await resolveAmapPosition(noConversion, { position: raw, isConverted: false, message: 'Get geolocation success.No need convert.' }), raw);
});

test('IP 和城市位置不能冒充精确定位，无论是否已偏移', async () => {
  for (const location_type of ['ip', 'ipcity', ' IP ']) {
    await assert.rejects(resolveAmapPosition(noConversion, { position: converted, location_type, isConverted: true }), rejectCode('APPROXIMATE_LOCATION'));
  }
});

test('未知转换状态或不完整成功片段必须拒绝，不猜测原始坐标系', async () => {
  for (const response of [
    { position: raw },
    { position: raw, isConverted: false },
    { position: raw, isConverted: 'true' },
    { position: raw, isConverted: false, message: 'Convert Success' },
    { position: raw, isConverted: false, message: 'convert success.' },
    { position: raw, isConverted: false, message: '定位成功' },
    { position: raw, message: 'Convert failed.' },
  ]) await assert.rejects(resolveAmapPosition(noConversion, response), rejectCode('COORDINATE_UNVERIFIED'));
});

test('SDK 方法或 lng/lat 字段都支持合法零坐标和范围边界', async () => {
  for (const position of [{ lng: 0, lat: 0 }, sdkPosition({ lng: 0, lat: 0 })]) {
    assert.deepEqual(await resolveAmapPosition(noConversion, { position, isConverted: true }), { lng: 0, lat: 0 });
  }
  assert.deepEqual(await resolveAmapPosition(noConversion, { position: { lng: 180, lat: -90 }, isConverted: true }), { lng: 180, lat: -90 });
});

test('拒绝缺失、非数字、无限和越界坐标及异常的 SDK getter', async () => {
  for (const position of [null, {}, { lng: NaN, lat: 0 }, { lng: 0, lat: Infinity }, { lng: 181, lat: 0 }, { lng: 0, lat: -91 }, { lng: null, lat: 0 }, { lng: '', lat: 0 }, { lng: false, lat: 0 }, { lng: '116.3', lat: 39.9 }, { getLng() { throw new Error('getter failed'); }, getLat: () => 0 }]) {
    await assert.rejects(resolveAmapPosition(noConversion, { position, isConverted: true }), rejectCode('COORDINATE_UNVERIFIED'));
  }
});

test('明确未转换且转换失败时才重试一次 gps 转换，不再偏移转换结果', async () => {
  for (const [isConverted, message] of [[false, 'Get geolocation success.Convert failed.'], [0, 'Get geolocation success.Convert request failed.']]) {
    let calls = 0;
    const sdk = { convertFrom(position, type, callback) {
      calls++;
      assert.deepEqual(position, [raw.lng, raw.lat]);
      assert.equal(type, 'gps');
      callback('complete', { info: 'ok', locations: [sdkPosition(converted)] });
    } };
    assert.deepEqual(await resolveAmapPosition(sdk, { position: raw, location_type: 'html5', isConverted, message }), converted);
    assert.equal(calls, 1);
  }
});

test('失败后已有成功证据时优先使用已转换坐标，不触发第二次转换', async () => {
  assert.deepEqual(await resolveAmapPosition(noConversion, { position: converted, isConverted: false, message: 'Convert failed.Convert Success.' }), converted);
});

test('转换服务失败、无结果或返回非法位置时保留明确转换错误', async () => {
  const failures = [
    ['error', { info: 'INVALID_USER_SCODE' }],
    ['no_data', {}],
    ['complete', {}],
    ['complete', { locations: [] }],
    ['complete', { locations: [{ lng: 181, lat: 0 }] }],
    ['complete', { info: 'fail', locations: [converted] }],
  ];
  for (const [status, result] of failures) {
    let calls = 0;
    const sdk = { convertFrom(position, type, callback) { calls++; callback(status, result); } };
    await assert.rejects(resolveAmapPosition(sdk, { position: raw, isConverted: false, message: 'Convert failed.' }), rejectCode('COORDINATE_CONVERSION_FAILED'));
    assert.equal(calls, 1);
  }
});

test('转换组件缺失或同步抛错不会保留未验证位置', async () => {
  for (const sdk of [null, {}, { convertFrom() { throw new Error('conversion unavailable'); } }]) {
    await assert.rejects(resolveAmapPosition(sdk, { position: raw, isConverted: false, message: 'Convert request failed.' }), rejectCode('COORDINATE_CONVERSION_FAILED'));
  }
});

test('地图服务错误保留 info、详细提供方消息、浏览器消息和 code', async () => {
  await assert.rejects(amapRequest(callback => callback('error', {
    info: 'POSITION_UNAVAILABLE',
    message: 'Get geolocation failed.',
    originMessage: 'Network location provider unavailable.',
    code: 2,
    position: raw,
  })), error => {
    assert.equal(error.message, 'POSITION_UNAVAILABLE');
    assert.equal(error.info, 'POSITION_UNAVAILABLE');
    assert.equal(error.providerMessage, 'Get geolocation failed.');
    assert.equal(error.originMessage, 'Network location provider unavailable.');
    assert.equal(error.code, 2);
    assert.equal('position' in error, false);
    assert.equal('response' in error, false);
    return true;
  });
});

test('字符串错误兼容旧接口，缺失 code 时使用 info', async () => {
  await assert.rejects(amapRequest(callback => callback('error', 'INVALID_USER_KEY')), /INVALID_USER_KEY/);
  await assert.rejects(amapRequest(callback => callback('error', { info: 'PERMISSION_DENIED', message: 'Geolocation permission denied' })), error => {
    assert.equal(error.code, 'PERMISSION_DENIED');
    assert.equal(error.providerMessage, 'Geolocation permission denied');
    return true;
  });
});

test('错误诊断不保留 URL 查询、凭据或经纬度文本', async () => {
  await assert.rejects(amapRequest(callback => callback('error', {
    info: 'POSITION_UNAVAILABLE',
    message: 'Request https://example.invalid/path?key=unit-private-key&location=116.3,39.9 failed; jscode=unit-private-code; latitude=39.9; longitude=116.3',
    originMessage: 'Bearer unit-private-token at 116.3,39.9',
  })), error => {
    const diagnostics = [error.message, error.info, error.providerMessage, error.originMessage, error.code].join(' ');
    assert.doesNotMatch(diagnostics, /unit-private|116\.3|39\.9|\?key=/);
    assert.match(error.providerMessage, /example\.invalid/);
    return true;
  });
});
