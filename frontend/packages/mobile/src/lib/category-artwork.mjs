// Generic navigation artwork only. Category names, IDs and visibility always come from the API.
export function categoryArtwork(name) {
  const label = String(name || '').split(' / ').slice(-1)[0];
  const group = /数码|电子|电脑|手机|耳机/.test(label) ? 'digital'
    : /图书|教材|书籍|文具/.test(label) ? 'books'
    : /运动|户外|球|健身/.test(label) ? 'sports'
    : /服饰|鞋|包|衣/.test(label) ? 'fashion'
    : /美妆|个护|护肤|彩妆/.test(label) ? 'beauty'
    : /生活|家居|宿舍|电器/.test(label) ? 'living' : '';
  return group ? '/static/categories/' + group + '.png' : '';
}
