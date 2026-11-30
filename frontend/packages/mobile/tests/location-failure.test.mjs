import test from 'node:test';
import assert from 'node:assert/strict';
import { locationFailure } from '../src/lib/meetup-location.mjs';

test('聚合结构化 FAILED 原因，明确拒权优先于超时和位置不可用',()=>{
 const denial=locationFailure('PERMISSION_DENIED');
 for(const field of ['providerMessage','originMessage','message','errMsg']){
  const error={info:'FAILED',code:'POSITION_UNAVAILABLE',message:'Geolocation timeout',[field]:'Geolocation permission denied'};
  assert.equal(locationFailure(error),denial);
 }
 assert.equal(locationFailure({info:'FAILED',providerMessage:'User denied Geolocation',originMessage:'TIMEOUT'}),denial);
 assert.equal(locationFailure({code:'USER_DENIED',message:'TIMEOUT'}),denial);
 assert.match(denial,/权限/);
});

test('兼容原生 errMsg 和中文拒绝说明，不把提示限定于单个字段',()=>{
 for(const error of [{errMsg:'chooseLocation:fail auth deny'},{errMsg:'getLocation:fail auth denied'},{message:'定位权限已被拒绝'},'用户拒绝定位授权']){
  assert.match(locationFailure(error),/拒绝/);
 }
});

test('只有 permission、授权或隐私字样不能推断用户拒绝',()=>{
 for(const error of ['permission status query failed','authorize unavailable','隐私接口暂不可用',{code:1,message:'FAILED'},null,undefined,{}]){
  const message=locationFailure(error);
  assert.doesNotMatch(message,/拒绝|未授权|未获得定位权限/);
 }
 assert.match(locationFailure({message:'permission status timeout'}),/超时/);
});

test('HTTPS 和不安全上下文给出安全访问提示，不误说用户拒权',()=>{
 for(const error of [{code:'HTTPS_REQUIRED'},{code:'INSECURE_CONTEXT'},{code:'SECURE_CONTEXT_REQUIRED'},'Only secure origins are allowed','Geolocation requires a secure context','HTTPS_ONLY',{name:'GeolocationPositionError',code:1,message:'Only secure origins are allowed'}]){
  const message=locationFailure(error);
  assert.match(message,/HTTPS/);assert.doesNotMatch(message,/拒绝|未授权/);
 }
});

test('不支持定位的环境有独立说明，搜索模式改用搜索语义',()=>{
 for(const error of ['GEOLOCATION_UNSUPPORTED','Geolocation is not supported',{name:'NotSupportedError'},'当前环境不支持定位']){
  assert.match(locationFailure(error),/不支持定位/);
  assert.match(locationFailure(error,'search'),/不支持地点搜索/);
 }
});

test('POSITION_UNAVAILABLE 不误归因权限，可转为手动选点',()=>{
 for(const error of [{code:'POSITION_UNAVAILABLE'},{info:'FAILED',originMessage:'POSITION_UNAVAILABLE'}]){
  const message=locationFailure(error);assert.match(message,/可用的位置/);assert.match(message,/手动选点/);assert.doesNotMatch(message,/权限|拒绝/);
 }
});

test('TIMEOUT 和 TIME_OUT 在定位、搜索场景中使用各自文案',()=>{
 for(const error of ['TIMEOUT','TIME_OUT','request timed out',{code:'FAILED',providerMessage:'地图服务超时'}]){
  assert.match(locationFailure(error),/定位超时/);
  assert.match(locationFailure(error,'search'),/地点搜索超时/);
 }
});

test('坐标转换失败和无法确认坐标系均明确未保存为预约位置',()=>{
 const conversion=locationFailure({code:'COORDINATE_CONVERSION_FAILED'});
 const unverified=locationFailure({code:'COORDINATE_UNVERIFIED'});
 assert.match(conversion,/转换.*失败/);assert.match(unverified,/无法确认.*坐标系/);
 assert.match(conversion,/尚未用于预约/);assert.match(unverified,/尚未用于预约/);
 assert.match(locationFailure({code:'COORDINATE_UNVERIFIED'},'search'),/搜索结果/);
});

test('仅 IP 范围不能被误说成准确位置或未授权',()=>{
 const message=locationFailure({info:'FAILED',code:'APPROXIMATE_LOCATION'});
 assert.match(message,/城市或 IP 范围/);assert.match(message,/不能作为准确见面地点/);assert.doesNotMatch(message,/权限|拒绝/);
 assert.match(locationFailure('APPROXIMATE_LOCATION','search'),/大致区域/);
});

test('地图 Key、安全码、域名和应用类型问题提示管理员检查配置',()=>{
 for(const code of ['INVALID_USER_KEY','INVALID_USER_SCODE','USERKEY_PLAT_NOMATCH','INVALID_USER_DOMAIN','USERKEY_NOT_EXIST','INVALID_USER_SIGNATURE']){
  const message=locationFailure({info:'FAILED',originMessage:code,message:'POSITION_UNAVAILABLE'});
  assert.match(message,/配置/);assert.match(message,/管理员/);assert.doesNotMatch(message,/用户拒绝/);
  assert.match(locationFailure(code,'search'),/地点搜索服务配置/);
 }
});

test('额度受限和服务不可用有可操作说明',()=>{
 assert.match(locationFailure('DAILY_QUERY_OVER_LIMIT'),/请求受限/);
 assert.match(locationFailure('ACCESS_TOO_FREQUENT','search'),/搜索请求.*频繁/);
 assert.match(locationFailure('SERVICE_NOT_AVAILABLE'),/服务暂不可用/);
 assert.match(locationFailure('SERVICE_NOT_AVAILABLE','search'),/地点搜索服务暂不可用/);
});

test('未知搜索失败不提示用户去解决定位权限',()=>{
 const message=locationFailure({info:'FAILED',message:'unknown response'},'search');
 assert.match(message,/地点搜索暂时失败/);assert.match(message,/关键词/);assert.doesNotMatch(message,/定位|权限|未授权/);
 assert.match(locationFailure('FAILED'),/暂时无法获取位置/);
});

test('原始 URL、令牌和个人位置从所有错误字段中都不会回显',()=>{
 const url='https://unit.invalid/secret-path?token=private-unit-token&latitude=31.234567';
 const sensitive=url+' 用户位置：测试宿舍楼201';
 for(const field of ['info','providerMessage','originMessage','code','message','errMsg']){
  for(const action of ['location','search']){
   const message=locationFailure({[field]:sensitive},action);
   for(const privateText of [url,'unit.invalid','private-unit-token','31.234567','测试宿舍楼201'])assert.equal(message.includes(privateText),false);
  }
 }
 assert.equal(locationFailure(sensitive).includes(sensitive),false);
});

test('仅明确地理位置错误类型解释数字 1/2/3，通用数字码不归咎权限',()=>{
 assert.match(locationFailure({name:'GeolocationPositionError',code:1,message:'FAILED'}),/拒绝/);
 assert.match(locationFailure({name:'GeolocationPositionError',code:2,message:'FAILED'}),/可用的位置/);
 assert.match(locationFailure({name:'GeolocationPositionError',code:3,message:'FAILED'}),/超时/);
 assert.doesNotMatch(locationFailure({code:1,message:'FAILED'}),/拒绝|权限/);
});

