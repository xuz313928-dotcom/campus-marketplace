import fs from 'node:fs/promises';
import {api,atomic,file} from './department-content.mjs';
const directory=new URL('../content/photography/',import.meta.url);
const manifest=JSON.parse(await fs.readFile(new URL('sources.json',directory),'utf8'));
let state={};try{state=JSON.parse(await fs.readFile(file('photography-private.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
if(process.argv.includes('--upload')){for(const image of manifest.assets){if(state[image.file])continue;const bytes=await fs.readFile(new URL(image.file,directory));const form=new FormData();form.append('file',new File([bytes],image.file,{type:'image/webp'}));state[image.file]=(await api('/admin/presentation/upload','POST',form)).url;await atomic('photography-private.json',state);console.log('Uploaded '+image.file+' ('+bytes.length+' bytes)');}}
if(process.argv.includes('--publish')){
 const changes=[{id:97,image:'conversation-wide.webp',desktop:'conversation-portrait.webp',motionEnabled:false,textTone:'LIGHT'},{id:73,image:'study-objects.webp'},{id:75,image:'city-ride.webp'},{id:87,image:'sound-detail.webp'},{id:91,image:'study-wide.webp',textTone:'DARK'}];
 const site=await api('/admin/presentation');
 for(const change of changes){const row=site.banners.find(b=>b.id===change.id);if(!row)throw Error('Missing configured campaign '+change.id);if(!state[change.image]||change.desktop&&!state[change.desktop])throw Error('Upload photography first');const next={...row,imageUrl:state[change.image],desktopImageUrl:change.desktop?state[change.desktop]:''};for(const key of ['motionEnabled','textTone'])if(key in change)next[key]=change[key];await api('/admin/presentation/banners/'+row.id,'PUT',next);console.log('Updated campaign '+row.id+' ('+row.placement+')');}
}

if(process.argv.includes('--verify')){
 const {createHash}=await import('node:crypto');
 for(const image of manifest.assets){if(!state[image.file])throw Error('Missing uploaded image '+image.file);const response=await fetch('https://campus-marketplace.campus-xuz313928.workers.dev'+state[image.file]);if(!response.ok||!response.headers.get('content-type')?.startsWith('image/webp'))throw Error('Image response invalid: '+image.file);const served=new Uint8Array(await response.arrayBuffer()),local=await fs.readFile(new URL(image.file,directory));if(createHash('sha256').update(served).digest('hex')!==createHash('sha256').update(local).digest('hex'))throw Error('Image content differs: '+image.file);console.log('Verified '+image.file+' ('+image.width+'×'+image.height+')');}
}
