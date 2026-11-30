import test from 'node:test';
import assert from 'node:assert/strict';
import { priceRangeError, flattenCategories, listingError, listingIssue } from '../src/lib/form-validation.mjs';

test('price filters reject inverted and non-money values without rejecting zero or open bounds', () => {
  assert.equal(priceRangeError('', ''), '');
  assert.equal(priceRangeError('0', '12.50'), '');
  assert.equal(priceRangeError('', '20'), '');
  for (const [min,max] of [['20','10'],['NaN',''],['Infinity',''],['-1','10'],['1.001',''],['1e2','']]) assert.ok(priceRangeError(min,max));
});
test('publishing rejects NaN and fractional-cent prices before creating a goods request', () => {
  const item={title:'九成新高等数学教材',description:'封面完整，内页有少量笔记，可当面验货。',price:'12.50',images:['/goods.jpg'],categoryId:'5'};
  assert.equal(listingError(item),'');
  for(const price of ['','0','NaN','Infinity','-2','9.999','1e3','100000000']) assert.ok(listingError({...item,price}));
  assert.ok(listingError({...item,categoryId:''}));
  assert.ok(listingError({...item,images:[]}));
});
test('nested categories retain leaf IDs and readable parent context', () => {
  assert.deepEqual(flattenCategories([{id:'1',name:'学习',children:[{id:'2',name:'教材'}]},{id:'3',name:'数码'}]),[{id:'2',name:'学习 / 教材'},{id:'3',name:'数码'}]);
  assert.deepEqual(flattenCategories(null),[]);
});
test('商品校验返回可定位字段，并与原有错误接口一致',()=>{
  const item={title:'九成新高等数学教材',description:'封面完整，内页有少量笔记，可当面验货。',price:'12.50',images:['/goods.jpg'],categoryId:'5'};
  assert.equal(listingIssue(item),null);
  for(const [field,value] of [['title','短'],['description',''],['price','12.345'],['images',[]],['categoryId','']]){
    const issue=listingIssue({...item,[field]:value});assert.equal(issue.field,field==='categoryId'?'category':field);assert.equal(issue.message,listingError({...item,[field]:value}));
  }
});
