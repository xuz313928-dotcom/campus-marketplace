import fs from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {mailConfig} from '../src/mail.mjs';
const root=new URL('../',import.meta.url),source=new URL('../../backend/.env',import.meta.url);
const values=parseEnv(await fs.readFile(source,'utf8'));
const config={provider:'SMTP',host:values.MAIL_HOST?.trim(),port:Number(values.MAIL_PORT),username:values.MAIL_USERNAME?.trim(),password:values.MAIL_PASSWORD,from:(values.MAIL_FROM||values.MAIL_USERNAME)?.trim()};
if(!['smtp.qq.com','smtp.163.com'].includes(config.host)||!mailConfig({MAIL_CONFIG:JSON.stringify(config)})){console.error('未生成配置。请在 backend/.env 填写 MAIL_HOST、MAIL_PORT=465、MAIL_USERNAME、MAIL_PASSWORD（SMTP授权码）；MAIL_FROM 默认使用发信邮箱。');process.exitCode=1;}else{const filename=new URL('.runtime/mail-secret-private.json',root),temp=new URL('.runtime/mail-secret-private.json.tmp',root),text=JSON.stringify(config,null,2)+'\n';await fs.writeFile(temp,text);JSON.parse(await fs.readFile(temp,'utf8'));await fs.rename(temp,filename);console.log('邮件配置已校验并写入本机私密文件；尚未上传或发送测试邮件，未输出授权码。');}
