// Desktop navigation and the in-page switchers share the same destinations.
// Role, status and message section remain filters owned by their respective pages.
const link=(id,label,path,icon)=>Object.freeze({id,label,path:'/pages/'+path,icon});
export const tasks={
 orders:link('orders','我的订单','orders/index','cart'),
 refunds:link('refunds','退款售后','refunds/index','refresh'),
 disputes:link('disputes','纠纷与申诉','disputes/index','help'),
 messages:link('messages','消息与预约','messages/index','chat'),
 notices:link('notices','系统通知','notifications/index','bell'),
 listings:link('listings','我的发布','mine/publications','edit'),
 saved:link('saved','我的收藏','mine/favorites','star'),
 history:link('history','浏览足迹','mine/history','view'),
};
export const taskGroups=[
 [tasks.orders,tasks.refunds,tasks.disputes],
 [tasks.messages,tasks.notices],
 [tasks.listings,tasks.saved,tasks.history],
];
export function taskHeader(id){
 const links=taskGroups.find(group=>group.some(item=>item.id===id));
 return links?{current:tasks[id],links}:null;
}
