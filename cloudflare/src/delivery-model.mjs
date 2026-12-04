import { fail } from './db.mjs';
export const DELIVERY_FEATURES = Object.freeze(['itemCount','estimatedDays','purchaseHour','purchaseWeekday','sellerCompletedCount','sellerLateRate','sellerMeanDeliveryDays','sellerMeanDelayDays','sellerCompleted30d','sellerLateRate30d']);
export const PHYSICAL_DELIVERY_FEATURES = Object.freeze([...DELIVERY_FEATURES,'totalWeightKg','totalVolumeLiters','maxDimensionCm','sameState','distanceKm']);
const finite = v => typeof v === 'number' && Number.isFinite(v);
const integer = v => Number.isSafeInteger(v) && v >= 0;
const probability = v => finite(v) && v >= 0 && v <= 1;
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const check = (ok, message) => { if (!ok) fail(400, message); };

export function validateDeliveryStudent(model, version) {
 check(object(model) && model.inputPrecision === 'float32' && probability(model.threshold), '学生模型定义无效');
 check(Array.isArray(model.featureNames) && model.featureNames.length > 0 && model.featureNames.length <= 24 && new Set(model.featureNames).size === model.featureNames.length && model.featureNames.every(n => typeof n === 'string' && /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(n)), '研究特征定义无效');
 const ensemble = version === 2;
 if (ensemble) {
  check(model.type === 'additive_regression_trees' && [DELIVERY_FEATURES,PHYSICAL_DELIVERY_FEATURES].some(names=>JSON.stringify(model.featureNames)===JSON.stringify(names)), 'V2交付特征须符合已声明的完整数据口径');
  check(finite(model.baseValue) && Math.abs(model.baseValue) <= 1e6 && finite(model.learningRate) && model.learningRate > 0 && model.learningRate <= 1 && Array.isArray(model.clip) && model.clip.length === 2 && model.clip[0] === 0 && model.clip[1] === 1, '加性学生模型参数无效');
  check(Array.isArray(model.trees) && model.trees.length > 0 && model.trees.length <= 128, '学生集成树数量无效');
 } else check(model.type === 'regression_tree', '不支持的学生模型');
 let total = 0;
 for (const tree of ensemble ? model.trees : [model]) {
  check(object(tree) && Array.isArray(tree.nodes) && tree.nodes.length > 0 && tree.nodes.length <= (ensemble ? 63 : 511) && integer(tree.root) && tree.root < tree.nodes.length, '研究模型树规模无效');
  total += tree.nodes.length;
  check(total <= (ensemble ? 4000 : 511), '学生模型总节点数过多');
  const seen = new Set();
  const visit = (index, depth) => {
   check(integer(index) && index < tree.nodes.length && !seen.has(index) && depth <= (ensemble ? 8 : 32), '研究模型树重复、循环或深度过大');
   seen.add(index); const node = tree.nodes[index]; check(object(node), '研究模型节点无效');
   if (Object.hasOwn(node,'value')) check(ensemble ? finite(node.value) && Math.abs(node.value) <= 1e6 : probability(node.value), '研究叶节点无效');
   else { check(integer(node.featureIndex) && node.featureIndex < model.featureNames.length && finite(node.threshold), '研究分裂节点无效'); visit(node.left,depth+1); visit(node.right,depth+1); }
  };
  visit(tree.root,0); check(seen.size === tree.nodes.length, '研究模型含不可达节点');
 }
 return model;
}

export function predictDeliveryStudent(model, features) {
 check(object(features), '请提供模型特征');
 const values = model.featureNames.map(name => { check(finite(features[name]) && Number.isFinite(Math.fround(features[name])), '交付特征缺失或不是有限数值：'+name); return Math.fround(features[name]); });
 const evaluate = tree => {
  let index = tree.root;
  for(let i=0;i<=tree.nodes.length;i++) {
   const node=tree.nodes[index]; check(object(node), '学生模型节点不存在');
   if(Object.hasOwn(node,'value')) return node.value;
   index=values[node.featureIndex] <= node.threshold ? node.left : node.right;
  }
  fail(400,'研究模型树存在循环');
 };
 if(model.type === 'regression_tree') return evaluate(model);
 check(model.type === 'additive_regression_trees','不支持的学生模型');
 const prediction=model.baseValue+model.learningRate*model.trees.reduce((sum,tree)=>sum+evaluate(tree),0);
 check(finite(prediction),'学生模型输出无效');
 return Math.max(0,Math.min(1,prediction));
}

export function validateServingData(bundle) {
 const serving=bundle.serving, model=bundle.models.student, names=model.featureNames;
 check(object(serving) && serving.domain === 'OLIST_DELIVERY','缺少外部交付预测数据域');
 check(Array.isArray(serving.features) && serving.features.length === names.length && new Set(serving.features.map(f=>f.name)).size === names.length,'交付特征范围定义无效');
 for(const name of names) { const f=serving.features.find(f=>f.name===name); check(f && finite(f.min) && finite(f.max) && f.min<=f.max && typeof f.unit==='string' && f.unit.length<=40,'交付特征范围无效：'+name); }
 check(Array.isArray(serving.cases) && serving.cases.length>0 && serving.cases.length<=50,'需要1至50条真实脱敏交付订单');
 const seen=new Set();
 for(const row of serving.cases) {
  check(object(row) && typeof row.id==='string' && /^[a-zA-Z0-9_-]{1,80}$/.test(row.id) && !seen.has(row.id),'交付订单标识无效或重复'); seen.add(row.id);
  check(typeof row.observedAt==='string' && Number.isFinite(Date.parse(row.observedAt)) && Date.parse(row.observedAt)>=Date.parse(bundle.splits.test.start) && Date.parse(row.observedAt)<=Date.parse(bundle.splits.test.end) && [0,1].includes(row.observedLabel),'交付订单观察时间或实际标签无效');
  check(object(row.features) && Object.keys(row.features).length===names.length && names.every(name=>finite(row.features[name])),'交付订单必须使用完整的决策时特征');
  predictDeliveryStudent(model,row.features);
 }
}
