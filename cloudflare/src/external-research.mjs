import { one, create, parse, requireAdmin, fail, now, audit } from './db.mjs';

const SOURCE = 'EXTERNAL_OLIST_DELIVERY_V1';
const BASE = '/admin/algorithms/external-research';
const finite = value => typeof value === 'number' && Number.isFinite(value);
const probability = value => finite(value) && value >= 0 && value <= 1;
const integer = value => Number.isSafeInteger(value) && value >= 0;
const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
const object = value => value && typeof value === 'object' && !Array.isArray(value);
function check(condition, message) { if (!condition) fail(400, message); }

export function predictExternalStudent(model, features) {
  check(object(features), '请提供研究模型特征');
  const values = model.featureNames.map(name => {
    check(finite(features[name]), '研究特征缺失或不是有限数值：' + name);
    return Math.fround(features[name]);
  });
  let index = model.root;
  for (let steps = 0; steps <= model.nodes.length; steps++) {
    const node = model.nodes[index];
    if (Object.hasOwn(node, 'value')) return node.value;
    index = values[node.featureIndex] <= node.threshold ? node.left : node.right;
  }
  fail(400, '研究模型树存在循环');
}

export function verifyExternalBundle(bundle) {
  return bundle.verification.examples.map((example, index) => {
    const actual = predictExternalStudent(bundle.models.student, example.features);
    return { index, actual, expected: example.studentProbability, matched: Math.abs(actual - example.studentProbability) <= 1e-7, observedLabel: example.observedLabel };
  });
}

export function validateExternalBundle(bundle) {
  check(object(bundle), '请选择训练脚本导出的研究结果 JSON');
  let encoded;
  try { encoded = JSON.stringify(bundle); } catch { fail(400, '研究结果无法序列化'); }
  check(new TextEncoder().encode(encoded).length <= 200000, '研究结果不能超过 200KB；不要上传原始订单');
  check(bundle.schemaVersion === 1 && bundle.sourceType === SOURCE, '不支持的研究数据版本');
  check(bundle.labelSource === 'source_observed_delivery' && bundle.distillationTargets === 'teacher_probability' && bundle.usage === 'RESEARCH_ONLY', '必须区分真实交付标签、教师软目标和研究用途');
  const sources = bundle.provenance?.sources;
  check(Array.isArray(sources) && sources.length === 2, '需要订单表与订单商品表两份真实来源');
  const files = new Set();
  for (const source of sources) {
    let url;
    try { url = new URL(source.url); } catch { fail(400, '数据来源地址无效'); }
    const filename = url.pathname.split('/').at(-1);
    check(url.protocol === 'https:' && url.hostname === 'www.kaggle.com' && !url.username && !url.password && url.pathname === '/api/v1/datasets/download/olistbr/brazilian-ecommerce/' + filename && ['olist_orders_dataset.csv', 'olist_order_items_dataset.csv'].includes(filename), '仅接受 Olist 原发布者的订单与商品表');
    check(source.name === filename && source.landingUrl === 'https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce', '数据来源名称或发布页不匹配');
    check(!files.has(filename), '数据来源不能重复'); files.add(filename);
    check(source.license === 'CC BY-NC-SA 4.0' && /^[a-f0-9]{64}$/.test(source.sha256 || '') && integer(source.rows) && source.rows > 0 && integer(source.bytes) && source.bytes > 0 && date(source.fetchedAt), '数据来源缺少许可、SHA256、行数或获取时间');
  }
  const dataset = bundle.dataset;
  check(object(dataset) && ['rawOrders', 'rawItems', 'eligibleOrders', 'usableSamples', 'positiveLabels', 'negativeLabels'].every(key => integer(dataset[key])), '数据样本统计无效');
  check(dataset.rawOrders === sources.find(s => s.url.includes('olist_orders_dataset.csv')).rows && dataset.rawItems === sources.find(s => s.url.includes('olist_order_items_dataset.csv')).rows, '原始行数与来源记录不一致');
  check(dataset.usableSamples >= 120 && dataset.usableSamples <= dataset.eligibleOrders && dataset.eligibleOrders <= dataset.rawOrders && dataset.positiveLabels + dataset.negativeLabels === dataset.usableSamples, '有效样本与交付标签统计不一致');
  const splits = ['train', 'validation', 'test'].map(key => bundle.splits?.[key]);
  for (const split of splits) check(object(split) && integer(split.samples) && split.samples > 0 && integer(split.positives) && integer(split.negatives) && split.positives > 0 && split.negatives > 0 && split.positives + split.negatives === split.samples && date(split.start) && date(split.end) && (split === splits[2] ? split.labelCutoff === null : date(split.labelCutoff)) && Date.parse(split.start) <= Date.parse(split.end), '时间分区须包含真实正负标签和明确时间');
  check(splits.reduce((sum, split) => sum + split.samples, 0) === dataset.usableSamples && splits.reduce((sum, split) => sum + split.positives, 0) === dataset.positiveLabels && splits.reduce((sum, split) => sum + split.negatives, 0) === dataset.negativeLabels, '时间分区样本数与有效交付标签不一致');
  check(Date.parse(splits[0].end) < Date.parse(splits[1].start) && Date.parse(splits[1].end) < Date.parse(splits[2].start), '训练、验证与测试时间不得重叠');
  check(Date.parse(splits[0].labelCutoff) <= Date.parse(splits[1].start) && Date.parse(splits[1].labelCutoff) <= Date.parse(splits[2].start), '训练或验证标签在后续决策时尚不可得');
  const model = bundle.models?.student;
  check(object(model) && model.type === 'regression_tree' && model.inputPrecision === 'float32' && probability(model.threshold), '不支持的蒸馏学生模型');
  check(Array.isArray(model.featureNames) && model.featureNames.length > 0 && model.featureNames.length <= 24 && new Set(model.featureNames).size === model.featureNames.length && model.featureNames.every(name => typeof name === 'string' && /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(name)), '研究特征定义无效');
  check(Array.isArray(model.nodes) && model.nodes.length > 0 && model.nodes.length <= 511 && integer(model.root) && model.root < model.nodes.length, '研究模型树规模无效');
  const seen = new Set();
  function visit(index, depth) {
    check(integer(index) && index < model.nodes.length && !seen.has(index) && depth <= 32, '研究模型树重复、循环或深度过大');
    seen.add(index); const node = model.nodes[index];
    check(object(node), '研究模型节点无效');
    if (Object.hasOwn(node, 'value')) check(probability(node.value), '研究叶节点不是有效概率');
    else { check(integer(node.featureIndex) && node.featureIndex < model.featureNames.length && finite(node.threshold), '研究分裂节点无效'); visit(node.left, depth + 1); visit(node.right, depth + 1); }
  }
  visit(model.root, 0); check(seen.size === model.nodes.length, '研究模型含不可达节点');
  for (const name of ['baseline', 'teacher', 'student']) {
    const metrics = bundle.report?.metrics?.[name];
    check(object(metrics) && ['precision', 'recall', 'f1', 'falsePositiveRate', 'rocAuc', 'prAuc', 'brier', 'threshold'].every(key => probability(metrics[key])) && finite(metrics.logLoss) && metrics.logLoss >= 0, '缺少基线、教师或学生的真实测试指标');
  }
  check(Array.isArray(bundle.verification?.examples) && bundle.verification.examples.length > 0 && bundle.verification.examples.length <= 3, '需要脱敏的跨运行时验证样例');
  for (const example of bundle.verification.examples) check(object(example) && [0, 1].includes(example.observedLabel) && probability(example.studentProbability) && probability(example.teacherProbability), '研究验证样例无效');
  check(verifyExternalBundle(bundle).every(row => row.matched), '学生模型推理与训练导出结果不一致');
  return bundle;
}

async function latest(ctx) { return one(ctx.db, "SELECT * FROM records WHERE kind='external_research' AND deleted_at IS NULL ORDER BY id DESC LIMIT 1"); }
function response(data) {
  // Preserve original provenance timestamps; the generic API formatter converts them to local time.
  return new Response(JSON.stringify({ code: 200, message: '成功', data }), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}
function view(record) { const body = parse(record.body); return { available: true, recordId: record.id, importedAt: body.importedAt, artifactSha256: body.artifactSha256, activeForCampusRisk: false, bundle: body.bundle }; }

export async function externalResearchRoutes(ctx) {
  if (ctx.path !== BASE && !ctx.path.startsWith(BASE + '/')) return undefined;
  requireAdmin(ctx);
  if (ctx.path === BASE && ctx.method === 'GET') { const record = await latest(ctx); return response(record ? view(record) : { available: false, activeForCampusRisk: false }); }
  if (ctx.path === BASE + '/import' && ctx.method === 'POST') {
    const bundle = validateExternalBundle(ctx.body.bundle);
    const bytes = new TextEncoder().encode(JSON.stringify(bundle));
    const artifactSha256 = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(v => v.toString(16).padStart(2, '0')).join('');
    const previous = await one(ctx.db, "SELECT * FROM records WHERE kind='external_research' AND deleted_at IS NULL AND json_extract(body,'$.artifactSha256')=? ORDER BY id DESC LIMIT 1", [artifactSha256]);
    if (previous && parse(previous.body).artifactSha256 === artifactSha256) return response(view(previous));
    const record = await create(ctx.db, 'external_research', { bundle, artifactSha256, importedAt: now() }, { ownerId: ctx.user.id, title: 'Olist 外部真实交付研究', state: 'RESEARCH_ONLY' });
    await audit(ctx, 'external-research-import', record.id);
    return response(view(record));
  }
  if (ctx.method === 'GET' && ctx.path === BASE + '/export') { const record = await latest(ctx); if (!record) fail(404, '尚未导入研究结果'); return response(parse(record.body).bundle); }
  if (ctx.method === 'POST' && ctx.path === BASE + '/verify') {
    const record = await latest(ctx); if (!record) fail(404, '尚未导入研究结果');
    const body = parse(record.body), bundle = validateExternalBundle(body.bundle), results = verifyExternalBundle(bundle);
    return response({ passed: results.every(row => row.matched), checked: results.length, results, recordId: record.id, artifactSha256: body.artifactSha256, sourceType: SOURCE, activeForCampusRisk: false });
  }
  fail(404, '研究接口不存在');
}
