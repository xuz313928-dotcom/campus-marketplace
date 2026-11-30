// 路由与金额只做展示校验，权限和信用判断始终由服务端执行。
export function assistantId(value) {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? String(value) : '';
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) ? value : '';
}

export function assistantPrice(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value.trim()))) return '';
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number.toFixed(2) : '';
}

const routes = new Set([
  '/pages/home/index', '/pages/search/index', '/pages/publish/index', '/pages/mine/publications',
  '/pages/goods/detail', '/pages/reservations/index', '/pages/reservations/detail',
  '/pages/orders/index', '/pages/orders/detail', '/pages/knowledge/detail', '/pages/credit/index', '/pages/chat/index',
  '/pages/refunds/index', '/pages/disputes/index', '/pages/notifications/index', '/pages/support/index',
]);
export function assistantActionPath(path) {
  if (typeof path !== 'string' || path.length > 512 || /[\s\\#]/.test(path)) return '';
  const [route, search, extra] = path.split('?');
  if (!routes.has(route) || extra !== undefined) return '';
  if (route === '/pages/knowledge/detail' && !/^id=[1-9]\d*$/.test(search || '')) return '';
  if (search && !/^(?:[A-Za-z][A-Za-z0-9]*=[A-Za-z0-9_%.-]*)(?:&[A-Za-z][A-Za-z0-9]*=[A-Za-z0-9_%.-]*)*$/.test(search)) return '';
  return path;
}

export function assistantPrompts(kind) {
  if (kind === 'GOODS') return [
    { title:'了解这件商品', note:'成色、描述与交易方式', icon:'shop', question:'请介绍这件商品的描述、成色和交易方式，有哪些信息还需要向卖家确认？' },
    { title:'分析卖家信誉', note:'信用记录与证据量', icon:'medal', question:'这位卖家的信誉怎么样？请结合信用证据和近期履约记录分析，不要只看分数。' },
    { title:'看看价格依据', note:'成交样本与价格参考', icon:'wallet', question:'这个商品的价格有参考依据吗？请说明历史成交样本和数据不足的地方。' },
    { title:'这单怎么交易', note:'下单、验货与确认', icon:'calendar', question:'买这件商品应该怎么交易？预约见面和线上下单分别要注意哪些步骤？' },
  ];
  if (kind === 'ONLINE' || kind === 'MEETUP') return [
    { title:'现在该做什么', note:'根据当前交易进度', icon:'list', question:'这笔交易现在是什么状态？作为当前用户，我下一步应该做什么？' },
    { title:'确认与评价', note:'交付后如何完成互评', icon:'chatboxes', question:'这笔交易需要怎样完成确认和评价？请说明当前还缺哪一步。' },
    { title:'信用何时更新', note:'观察期与结算条件', icon:'medal', question:'这笔交易计入信用了吗？如果还没计入，请说明观察期和待满足的条件。' },
    { title:'遇到问题怎么办', note:'售后、争议和申诉', icon:'help', question:'这笔交易如果有问题，应该去哪里申请售后或提交争议、申诉？' },
  ];
  return [
    { title:'挑商品、看卖家', note:'先关联一件在售商品', icon:'shop', selectProduct:true },
    { title:'读懂我的信用', note:'分数背后的真实记录', icon:'medal', question:'我的信用分和证据量应该怎么看？50分是否意味着信用不好？' },
    { title:'发布与管理', note:'发布与管理商品', icon:'compose', question:'如何发布并管理我的商品？违规商品会如何处理？' },
    { title:'了解交易流程', note:'预约、确认、评价', icon:'calendar', question:'校园交易从预约、卖家接受、双方确认到评价和信用更新的完整流程是什么？' },
  ];
}

export function assistantReplyValid(reply) {
  return !!reply && typeof reply.answer === 'string' && !!reply.answer.trim()
    && ['FIXED_GUIDANCE', 'GROUNDED_MODEL'].includes(reply.mode);
}

export function assistantRetrievalText(value) {
  if (!value || typeof value !== 'object') return '';
  if (value.status === 'UNAVAILABLE') return '知识资料暂时无法检索，本次根据业务数据与平台规则回答';
  if (value.vectorUsed === true && Number.isInteger(value.matchedCount) && value.matchedCount > 0) return '已检索相关知识资料，本次采用的依据见下方';
  if (value.vectorUsed === true) return '未找到足够相关的知识片段，本次依据业务数据与平台规则';
  return '';
}
export function assistantCitationLabel(citation) {
  return /^KB-/.test(citation?.id || '') ? '查看资料原文' : '查看相关功能';
}

// Presentation-only cleanup: keep the source document and all business rules intact.
export function withoutPageMetadata(value){
 return String(value||'').replace(/^\s*(?:页面|页面路径|路由)\s*[:：]\s*\/pages\/[^\n]*$/gm,'').replace(/\n{3,}/g,'\n\n').trim();
}

// Keep the original reference available on demand, without exposing internal route metadata.
export function assistantSources(citations=[]){
 const seen=new Set();
 return citations.map((citation,index)=>{
  const raw=String(citation.text||'');
  const linked=raw.match(/(?:^|\n)\s*(?:页面|页面路径|路由)\s*[:：]\s*(\/pages\/[^\s]+)/);
  const clean=withoutPageMetadata(raw);
  const lines=clean.split(/\r?\n/),first=lines[0]?.replace(/^#+\s*/,'').trim();
  const heading=first&&first.length<=40&&!/[。！？；]/.test(first)?first:'';
  const title=heading||citation.title||'参考资料';
  const text=heading&&heading!==citation.title?lines.slice(1).join('\n').trim():clean;
  const signature=JSON.stringify([citation.title,clean]);
  if(seen.has(signature))return null;seen.add(signature);
  return {...citation,key:String(citation.id||index)+':'+index,title,documentTitle:citation.title||'',text,path:assistantActionPath(citation.path||linked?.[1])};
 }).filter(Boolean);
}

export function assistantReadableText(value,pageTitles={}){
 return String(value||'').replace(/\[([^\]]+)\]\((\/pages\/[^)]+)\)/g,'$1').replace(/`(\/pages\/[^`]+)`/g,'$1').replace(/\/pages\/[A-Za-z0-9_/-]+(?:\?[A-Za-z0-9_%=&.-]+)?/g,path=>pageTitles[path.split('?')[0]]||'相关页面');
}
