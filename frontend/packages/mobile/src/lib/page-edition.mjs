export function pageEdition(title){
 const entries={'交易纠纷':'Resolution','订单纠纷':'Resolution','我的纠纷':'Resolution','纠纷详情':'Resolution','个人中心':'My Space','平台资料':'Guide','消息与预约':'Messages','线下预约':'Appointments','我的订单':'Orders','订单详情':'Order Detail','订单支付':'Payment','发起纠纷':'Resolution','申诉复核':'Appeal','预约详情':'Appointment','退款与售后':'Aftercare','纠纷与申诉':'Resolution','系统通知':'Notifications','资料与设置':'Settings','发布闲置':'New Listing','编辑闲置':'Edit Listing','我的收藏':'Saved Items','浏览足迹':'Recently Viewed','我的发布':'My Listings','校园信用档案':'Trust','信用档案':'Trust','以图搜商品':'Visual Search','校园动态':'Campus Life','发布动态':'New Story','全部分类':'Categories','交易评价':'Reviews','知识详情':'Guide'};
 return entries[title]||'';
}

export function pageKind(title){
 if(["个人中心","校园动态"].includes(title))return "visual";
 if(["交易纠纷","线下预约","消息与预约","我的订单","退款与售后","系统通知","我的收藏","浏览足迹","我的发布","全部分类","交易评价","我的纠纷","纠纷与申诉"].includes(title))return "index";
 if(["资料与设置","发布闲置","编辑闲置","发布动态","以图搜商品"].includes(title))return "form";
 return "detail";
}
