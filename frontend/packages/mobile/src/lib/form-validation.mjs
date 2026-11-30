export function priceRangeError(min, max) {
  const valid = value => value === '' || (/^\d+(\.\d{1,2})?$/.test(String(value).trim()) && Number.isFinite(Number(value)) && Number(value) >= 0);
  if (!valid(min) || !valid(max)) return '价格请填写非负金额，最多保留两位小数。';
  if (min !== '' && max !== '' && Number(min) > Number(max)) return '最低价不能高于最高价。';
  return '';
}

export function flattenCategories(tree, prefix = '', includeParents = false) {
  return (Array.isArray(tree) ? tree : []).flatMap(category => {
    const label = prefix ? prefix + ' / ' + category.name : category.name;
    const current = category.id != null ? [{id:category.id,name:label,...(Object.prototype.hasOwnProperty.call(category,'iconUrl')?{iconUrl:category.iconUrl}:{})}] : [];
    return category.children?.length ? [...(includeParents?current:[]),...flattenCategories(category.children,label,includeParents)] : current;
  });
}

export function listingIssue({ title, description, price, images, categoryId }) {
  const issue = (field, message) => ({ field, message });
  if (String(title || '').trim().length < 5) return issue('title', '请填写至少 5 个字的商品标题。');
  if (String(description || '').trim().length < 10) return issue('description', '请填写至少 10 个字的商品描述，说明成色和瑕疵。');
  if (!/^\d+(\.\d{1,2})?$/.test(String(price).trim()) || !Number.isFinite(Number(price)) || Number(price) <= 0) return issue('price', '请输入大于 0 的价格，最多保留两位小数。');
  if (Number(price) > 99999999.99) return issue('price', '价格不能超过 99999999.99 元。');
  if (!Array.isArray(images) || images.length < 1 || images.length > 9) return issue('images', '请上传 1–9 张商品照片。');
  if (categoryId === '' || categoryId == null) return issue('category', '请选择商品分类。');
  return null;
}

export function listingError(values) {
  return listingIssue(values)?.message || '';
}
