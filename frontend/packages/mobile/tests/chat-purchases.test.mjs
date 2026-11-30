import test from 'node:test';
import assert from 'node:assert/strict';
import { chatPurchases } from '../src/lib/chat-purchases.mjs';
const row={orderNo:'ORD123',goodsId:30,goodsTitle:'已购商品',goodsImage:'/uploads/a.jpg',buyerId:1,sellerId:2,actualAmount:'42.00',status:'PAID'};
test('已购卡片排除未付取消和其他卖家订单，买卖双方均可查看同一真实交易',()=>{
 const rows=[row,{...row,orderNo:'PENDING',status:'PENDING_PAYMENT'},{...row,orderNo:'CANCEL',status:'CANCELLED'},{...row,orderNo:'OTHER',sellerId:3}];assert.deepEqual(chatPurchases(rows,1,2).map(r=>r.orderNo),['ORD123']);assert.equal(chatPurchases(rows,2,1).length,1);assert.equal(chatPurchases(rows,9,2).length,0);assert.equal(chatPurchases(rows,1,1).length,0);
});
test('实付价含合法0，缺失金额与非法订单编号不生成虚假卡片，同件商品不同订单独立展示',()=>{
 assert.equal(chatPurchases([{...row,actualAmount:0}],1,2)[0].price,0);for(const v of [null,undefined,'',true,-1,'NaN'])assert.equal(chatPurchases([{...row,actualAmount:v}],1,2).length,0);assert.equal(chatPurchases([{...row,orderNo:'../../x'}],1,2).length,0);assert.equal(chatPurchases([row,row,{...row,orderNo:'ORD456'}],1,2).length,2);
});
