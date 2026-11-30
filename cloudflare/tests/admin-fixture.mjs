import fs from 'node:fs/promises';
import {SQLiteD1} from './sqlite-d1.mjs';
import {hash,passwordHash} from '../src/auth.mjs';
export async function adminFixture(worker){
 const db=new SQLiteD1(await fs.readFile(new URL('../schema.sql',import.meta.url),'utf8')),media=new SQLiteD1(await fs.readFile(new URL('../media-schema.sql',import.meta.url),'utf8'));
 const env={DB:db,MEDIA_DB:media,SECRET_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),PUBLIC_ORIGIN:'https://isolated.campus.test'},pending=[];
 const token='isolated-administration-access',password='AdminFixture2026A',stamp=new Date().toISOString(),expires=new Date(Date.now()+86400000).toISOString();
 for(const [id,username,roles] of [[1,'audit_admin',['ADMIN']],[2,'audit_buyer',['USER']],[3,'audit_seller',['USER']],[4,'audit_other',['USER']]])db.db.prepare('INSERT INTO users(id,username,email,password_hash,roles,profile,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(id,username,username+'@example.test',await passwordHash(password),JSON.stringify(roles),JSON.stringify({campusId:12}),stamp,stamp);
 db.db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?,?)').run(await hash(token),await hash(token+'refresh'),1,expires,expires,stamp);
 const insert=(id,kind,state,title,body={},owner=null,peer=null,goods=null,time=stamp)=>db.db.prepare('INSERT INTO records(id,kind,state,title,body,owner_id,peer_id,goods_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,kind,state,title,JSON.stringify(body),owner,peer,goods,time,time);
 insert(10,'role','ACTIVE','ADMIN',{permissions:[]});insert(11,'role','ACTIVE','USER',{permissions:[]});insert(12,'campus','ACTIVE','隔离校园',{name:'隔离校园',code:'ISOLATED',status:'ACTIVE'});insert(13,'category','ACTIVE','隔离教材',{name:'隔离教材',enabled:true,sortOrder:0});
 for(let i=0;i<26;i++)insert(20+i,'tag','ACTIVE','功能标签'+i,{name:'功能标签'+i,enabled:true,description:'隔离标签 '+i});
 for(let i=0;i<5;i++)insert(60+i,'goods','APPROVED','隔离商品'+i,{description:'只存在于内存中的功能检查商品',price:100+i,stock:1,categoryId:13,campusId:12,condition:'LIGHTLY_USED',images:[],goodsType:'PHYSICAL',deliveryMethod:'BOTH'},3);
 insert(100,'order','PAID','蓝色订单',{orderNo:'AUDIT-PAID',actualAmount:100,totalAmount:100,goodsType:'PHYSICAL',deliveryMethod:'EXPRESS',paymentStarted:true,paymentTime:stamp,paymentMethod:'ALIPAY',pendingCaseCount:0},2,3,60);
 insert(101,'order','SHIPPED','红色订单',{orderNo:'AUDIT-SHIPPED',actualAmount:101,totalAmount:101,goodsType:'PHYSICAL',deliveryMethod:'EXPRESS',paymentStarted:true,paymentTime:stamp,paymentMethod:'ALIPAY',trackingNumber:'AUDIT-TRACK-101',company:'SHUNFENG',shippedAt:stamp,pendingCaseCount:0},2,3,61);
 insert(102,'order','PAID','完成订单',{orderNo:'AUDIT-COMPLETE',actualAmount:102,totalAmount:102,goodsType:'PHYSICAL',deliveryMethod:'EXPRESS',paymentStarted:true,paymentTime:stamp,paymentMethod:'ALIPAY',trackingNumber:'AUDIT-TRACK-102',company:'YUANTONG',pendingCaseCount:0},2,3,62);db.db.prepare("UPDATE records SET state='COMPLETED' WHERE id=102").run();
 insert(110,'meetup','COMPLETED','隔离预约',{buyerConfirmed:true,sellerConfirmed:true,meetupPlace:'隔离图书馆',meetupTime:stamp,pendingCaseCount:0,actualAmount:103,price:103},2,3,63);
 insert(200,'review','PUBLISHED','线上评价',{tradeType:'ORDER',tradeId:100,rating:5,content:'线上评价唯一内容'},2,3,60);insert(201,'review','PUBLISHED','线下评价',{tradeType:'MEETUP',tradeId:110,rating:4,content:'线下评价唯一内容'},2,3,63);insert(202,'review','HIDDEN','隐藏评价',{tradeType:'ORDER',tradeId:102,rating:3,content:'隐藏内容'},3,2,62);
 insert(300,'audit','ACTIVE','审查操作甲',{action:'审查操作甲',operator:'audit_admin',target:'60'},1,null,null,'2026-11-30T01:00:00.000Z');insert(301,'audit','ACTIVE','审查操作乙',{action:'审查操作乙',operator:'audit_buyer',target:'61'},2,null,null,'2026-11-30T02:00:00.000Z');insert(302,'audit','ACTIVE','历史审查',{action:'历史审查',operator:'audit_admin',target:'62'},1,null,null,'2026-11-29T01:00:00.000Z');
 insert(310,'report','PENDING','隔离举报',{reason:'举报依据隔离检查',targetType:'GOODS',targetId:64},2);
 insert(311,'notification','UNREAD','隔离系统通知',{content:'只用于本地端到端验收',type:'SYSTEM'},2);
 insert(320,'case','PENDING','预约交付争议',{tradeType:'MEETUP',tradeId:110,description:'隔离预约争议证据核对',evidence:[],events:[]},2,3,63);
 insert(321,'case','UPHELD','已处理预约争议',{tradeType:'MEETUP',tradeId:110,description:'隔离申诉原记录',evidence:[],events:[],penaltyType:null},2,3,63);
 insert(330,'refund','PENDING','隔离退款申请',{tradeType:'ORDER',tradeId:100,refundNo:'AUDIT-RF-330',orderNo:'AUDIT-PAID',refundAmount:100,amount:100,reason:'隔离退款处理检查'},2,3,60);
 insert(340,'dispute','ESCALATED','隔离线上争议',{tradeType:'ORDER',tradeId:101,description:'隔离线上争议核验',evidence:[],events:[]},2,3,61);
 insert(350,'appeal','PENDING','隔离申诉复核',{tradeType:'MEETUP',tradeId:110,targetType:'case',targetId:321,reason:'隔离申诉说明'},2,3,63);
 async function request(route,method='GET',body,asToken=token){const headers={...(asToken?{Authorization:'Bearer '+asToken}:{})};let payload;if(body!==undefined){if(body instanceof FormData)payload=body;else{headers['Content-Type']='application/json';payload=JSON.stringify(body);}}const response=await worker.fetch(new Request(env.PUBLIC_ORIGIN+'/api'+route,{method,headers,body:payload}),env,{waitUntil:p=>pending.push(Promise.resolve(p))});const result=response.headers.get('content-type')?.includes('json')?await response.json():null;return{status:response.status,data:result?.data,message:result?.message,response};}
 async function api(route,method='GET',body){const r=await request(route,method,body);if(r.status!==200)throw Error(route+' '+r.status+' '+r.message);return r.data;}
 return{db,media,env,token,password,api,request,pending,close:()=>{db.close();media.close();}};
}
