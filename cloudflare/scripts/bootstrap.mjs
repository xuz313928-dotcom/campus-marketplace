import fs from 'node:fs/promises';
import path from 'node:path';
import{fileURLToPath}from'node:url';
import{passwordHash,random,hash}from'../src/auth.mjs';
import{now,later,DAY}from'../src/db.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),runtime=path.join(root,'cloudflare/.runtime');
await fs.mkdir(runtime,{recursive:true});
async function atomic(filename,value){const serialized=typeof value==='string'?value:JSON.stringify(value,null,2)+'\n';if(typeof value!=='string')JSON.parse(serialized);const temp=filename+'.tmp';await fs.writeFile(temp,serialized);await fs.rename(temp,filename);}
const secretPath=path.join(runtime,'bootstrap-private.json');let secrets;try{secrets=JSON.parse(await fs.readFile(secretPath,'utf8'));}catch{secrets={username:'admin',password:crypto.randomUUID().replaceAll('-','').slice(0,25)+'Aa9',email:'admin@campus.invalid',bootstrapAccessToken:random(),bootstrapRefreshToken:random(),secretEncryptionKey:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64'),createdAt:now()};await atomic(secretPath,secrets);}
const esc=value=>value===null?'NULL':typeof value==='number'?String(value):"'"+String(value).replaceAll("'","''")+"'";
const time=now(),sql=[];
sql.push(`INSERT OR IGNORE INTO users(username,email,password_hash,roles,profile,status,created_at,updated_at) VALUES(${[secrets.username,secrets.email,await passwordHash(secrets.password),'["ADMIN"]',JSON.stringify({nickname:'平台管理员'}),'ACTIVE',time,time].map(esc).join(',')});`);
const permissions=[...new Set([...(await fs.readFile(path.join(root,'backend/src/main/java/com/campus/marketplace/common/security/PermissionCodes.java'),'utf8')).matchAll(/public static final String \w+\s*=\s*"([^"]+)"/g)].map(m=>m[1]))];
function addRecord(kind,title,body,state='ACTIVE'){sql.push(`INSERT INTO records(kind,state,title,body,created_at,updated_at) SELECT ${[kind,state,title,JSON.stringify(body),time,time].map(esc).join(',')} WHERE NOT EXISTS(SELECT 1 FROM records WHERE kind=${esc(kind)} AND title=${esc(title)});`);}
addRecord('role','ADMIN',{description:'平台管理员',permissions});addRecord('role','USER',{description:'学生用户',permissions:[]});
const categories=[['数码电子','digital'],['图书教材','books'],['运动户外','sports'],['服饰鞋包','fashion'],['美妆个护','beauty'],['生活用品','living'],['文具办公','office'],['影音娱乐','entertainment'],['骑行出行','ride'],['其他闲置','misc']];
categories.forEach(([name,image],i)=>addRecord('category',name,{name,description:'',enabled:true,parentId:null,sortOrder:i,iconUrl:'/static/categories/'+image+'.png'}));
['全新','二手','正品','可议价','当面交易','快递寄送'].forEach(name=>addRecord('tag',name,{name,description:'',enabled:true}));
addRecord('campus','默认校区',{code:'DEFAULT',name:'默认校区',status:'ACTIVE'});
const brand={siteName:'校园集市',logoUrl:'/static/branding/campus.svg',faviconUrl:'/static/branding/campus.svg'};
for(const[key,value]of Object.entries({branding:brand,supportConfig:{aiEnabled:false}}))sql.push(`INSERT OR IGNORE INTO settings(key,value,updated_at) VALUES(${esc(key)},${esc(JSON.stringify(value))},${esc(time)});`);
addRecord('banner','让闲置，再上场。',{imageUrl:'/static/campaigns/market-launch.svg',desktopImageUrl:'',videoUrl:null,description:'',overline:'',textTone:'NONE',buttonText:'',linkUrl:'',placement:'HOME',motionEnabled:true,desktopEditorial:false,sortOrder:0},'ENABLED');
addRecord('banner','校园里的新鲜事',{imageUrl:'/static/campaigns/campus-stories.svg',videoUrl:null,description:'',overline:'',textTone:'NONE',buttonText:'',linkUrl:'/pages/community/index',placement:'HOME',motionEnabled:true,desktopEditorial:false,sortOrder:1},'ENABLED');
const rules=JSON.parse(await fs.readFile(path.join(root,'backend/src/main/resources/knowledge/platform-rules.json'),'utf8')).rules;
const content=rules.map(r=>r.title+'\n'+r.text+'\n页面：'+r.path).join('\n\n'),chunks=[];
for(let start=0;start<content.length;start+=600)chunks.push({chunkNo:chunks.length,text:content.slice(start,start+720),pageNumber:null});
addRecord('knowledge','校园集市交易与信用规则',{filename:'platform-rules.md',content,chunks,generation:'builtin-v1',enabled:true,indexedChunkCount:0,systemDefault:true},'INDEXING');
sql.push(`INSERT OR IGNORE INTO sessions(access_hash,refresh_hash,user_id,expires_at,refresh_expires_at,created_at) SELECT ${esc(await hash(secrets.bootstrapAccessToken))},${esc(await hash(secrets.bootstrapRefreshToken))},id,${esc(later(6*3600000))},${esc(later(14*DAY))},${esc(time)} FROM users WHERE username=${esc(secrets.username)};`);
await atomic(path.join(runtime,'bootstrap.sql'),sql.join('\n')+'\n');
console.log('云端初始化脚本与独立管理员凭证已保存至 cloudflare/.runtime；未输出任何口令或令牌。');
