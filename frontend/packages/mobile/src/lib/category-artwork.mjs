// Generic navigation artwork only. Category names, IDs and visibility always come from the API.
// Only these exact pairs were shared by the original seed data.
const legacy = new Map([
  ['文具办公', 'books'], ['影音娱乐', 'digital'], ['骑行出行', 'sports'], ['其他闲置', 'living']
]);
export function categoryArtwork(name, configured) {
  const label = String(name || '').split(' / ').slice(-1)[0];
  if (configured && (!legacy.has(label) || configured !== '/static/categories/' + legacy.get(label) + '.png')) return configured;
  const group = /文具|办公用品|办公文具/.test(label) ? 'office'
    : /影音|音响|娱乐/.test(label) ? 'entertainment'
    : /骑行|单车|自行车|出行/.test(label) ? 'ride'
    : label === '其他闲置' ? 'misc'
    : /数码|电子|电脑|手机|耳机/.test(label) ? 'digital'
    : /图书|教材|书籍/.test(label) ? 'books'
    : /运动|户外|球|健身/.test(label) ? 'sports'
    : /服饰|鞋|包|衣/.test(label) ? 'fashion'
    : /美妆|个护|护肤|彩妆/.test(label) ? 'beauty'
    : /生活|家居|宿舍|电器/.test(label) ? 'living' : '';
  return group ? '/static/categories/' + group + '.png' : '';
}
