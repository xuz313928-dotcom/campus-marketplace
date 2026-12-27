// Optional preparation step for the public desktop catalogue. Only bundle
// catalog artwork. User files, order evidence and account data stay on the API.
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join,resolve} from 'node:path'

const directory=fileURLToPath(new URL('../.runtime/catalog-images/',import.meta.url))
const origin='https://campus-marketplace.campus-xuz313928.workers.dev'
const asset=/^\/assets\/catalog-[a-f0-9]{32}\.(?:jpg|webp|png)$/
const maxBytes=4*1024*1024
export function publicImage(src){
 if(typeof src!=='string'||src.length>500||src.includes('..'))return false
 return /^https:\/\/cdn\.dummyjson\.com\/product-images\/[a-z0-9-]+\/[a-z0-9&'-]+\/\d+\.webp$/.test(src)
  ||/^https:\/\/covers\.openlibrary\.org\/b\/id\/\d+-L\.jpg$/.test(src)
  ||/^https:\/\/(?:thumb|upload)\.wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[a-f0-9]\/[a-f0-9]{2}\/[\w.()%,-]+(?:\/\d+px-[\w.()%,-]+)?\.(?:jpg|jpeg|png)(?:\?utm_source=commons\.wikimedia\.org(?:&utm_(?:campaign|content)=[\w-]+)*)?$/i.test(src)
}
export function formatOf(bytes){
 if(bytes.length<256||bytes.length>maxBytes)return null
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217)return 'jpg'
 if(bytes.readUInt32BE(0)===0x89504e47&&bytes.readUInt32BE(4)===0x0d0a1a0a)return 'png'
 if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'&&bytes.readUInt32LE(4)+8===bytes.length)return 'webp'
 return null
}
function filename(bytes){
 const ext=formatOf(bytes)
 if(!ext)throw Error('Unexpected image body')
 return '/assets/catalog-'+createHash('sha256').update(bytes).digest('hex').slice(0,32)+'.'+ext
}
const cover=row=>row.coverImage||row.images?.[0]
export function buildIndex(rows,paths){
 const files={},details={},shelves={}
 for(const row of rows){
  if(row.status!=='APPROVED'||!Number.isSafeInteger(row.id)||!Number.isSafeInteger(row.categoryId))continue
  const src=cover(row)
  const path=paths.get(src)
  if(!publicImage(src)||!asset.test(path))continue
  files[src]=path
  details[row.id]=path
  for(const key of ['all',row.categoryId]){
   const list=shelves[key]??=[]
   if(list.length<3&&!list.includes(path))list.push(path)
  }
 }
 return {files,details,shelves}
}
async function atomic(file,bytes){
 const tmp=file+'.tmp'
 await writeFile(tmp,bytes)
 if(!(await readFile(tmp)).equals(bytes))throw Error('Incomplete image build')
 await rename(tmp,file)
}
async function download(src){
 const signal=AbortSignal.timeout(22000)
 let url=new URL(src)
 for(let hop=0;hop<5;hop++){
  const r=await fetch(url,{signal,redirect:'manual'})
  if(r.status>=300&&r.status<400&&r.headers.has('location')){
   await r.body?.cancel()
   url=new URL(r.headers.get('location'),url)
   if(!src.startsWith('https://covers.openlibrary.org/')||url.protocol!=='https:'||url.port||url.username||url.password||
      !/^(?:[a-z0-9-]+\.)*archive\.org$/.test(url.hostname)||!/^\/(?:download\/(?:olcovers\d+|l_covers_\d+)\/|view_archive\.php$)/.test(url.pathname))throw Error('Unexpected redirect')
   continue
  }
  if(r.status!==200||!/^image\/(jpeg|webp|png)\b/.test(r.headers.get('content-type')||'')||Number(r.headers.get('content-length'))>maxBytes)throw Error('Image response '+r.status)
  const parts=[]
  let size=0
  for await(const chunk of r.body){
   size+=chunk.byteLength
   if(size>maxBytes)throw Error('Image exceeds limit')
   parts.push(chunk)
  }
  return Buffer.concat(parts)
 }
 throw Error('Too many redirects')
}
async function prepare(){
 await mkdir(directory,{recursive:true})
 const rows=[]
 for(let page=0;page<20;page++){
  const res=await fetch(origin+'/api/goods?status=APPROVED&size=20&page='+page+'&sortBy=createdAt&sortDirection=DESC',{redirect:'error',signal:AbortSignal.timeout(20000)})
  if(!res.ok)throw Error('Public catalogue unavailable')
  const {data}=await res.json()
  if(!Array.isArray(data?.content))throw Error('Invalid catalogue data')
  rows.push(...data.content)
  if(!data.content.length||rows.length>=data.totalElements)break
 }
 const paths=new Map(),pending=[...new Set(rows.filter(r=>r.status==='APPROVED').map(cover).filter(publicImage))]
 const count=pending.length
 const old=await readIndex()
 async function processNext(){
  while(pending.length){
   const src=pending.shift()
   const saved=old?.files[src]
   if(asset.test(saved)&&!process.argv.includes('--refresh')){
    try{if(filename(await readFile(join(directory,saved.slice(8))))===saved){paths.set(src,saved);continue}}catch{}
   }
   try{
    const bytes=await download(src)
    const path=filename(bytes)
    await atomic(join(directory,path.slice(8)),bytes)
    paths.set(src,path)
   }catch(err){console.warn('Image skipped:',new URL(src).hostname,err.message.slice(0,70))}
  }
 }
 await Promise.all(Array.from({length:4},processNext))
 if(!paths.size)throw Error('No public catalog artwork downloaded')
 const index=buildIndex(rows,paths)
 await atomic(join(directory,'index.json'),Buffer.from(JSON.stringify(index)))
 console.log('Bundled '+paths.size+'/'+count+' catalog covers, public listings '+rows.length)
}
async function readIndex(){
 try{return JSON.parse(await readFile(join(directory,'index.json'),'utf8'))}
 catch(err){if(err.code==='ENOENT')return null;throw err}
}
const upload=/^\/api\/uploads\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(png|jpg|webp)$/
export function publicPreview(row,res,expectedSize=0){
 const size=Number(res.headers.get('content-length')??expectedSize)
 const cache=res.headers.get('cache-control')||''
 return row.status==='APPROVED'&&upload.test(cover(row))&&res.status===200&&
  /\bpublic\b/i.test(cache)&&!/\b(private|no-store)\b/i.test(cache)&&
  /^image\/(png|jpeg|webp)\b/i.test(res.headers.get('content-type')||'')&&size>220000&&size<=5*1024*1024
}

// Only at release time. Recheck the current public shelf without credentials.
// Never persist an upload in the build cache or carry previews into later releases.
async function firstPage(root,index,ffmpeg){
 const res=await fetch(origin+'/api/goods?status=APPROVED&size=20&page=0&sortBy=createdAt&sortDirection=DESC',{redirect:'error',signal:AbortSignal.timeout(12000)})
 if(!res.ok)throw Error('Public shelf unavailable')
 const rows=(await res.json()).data.content.filter(row=>row.status==='APPROVED').slice(0,20)
 const previews={}
 index.previews=previews
 for(const row of rows){
  const url=cover(row)
  if(!upload.test(url))continue
  const options={redirect:'error',signal:AbortSignal.timeout(20000)}
  const meta=await fetch(origin+url,{...options,method:'HEAD'})
  if(!publicPreview(row,meta))continue
  const image=await fetch(origin+url,options)
  const size=Number(meta.headers.get('content-length'))
  if(!publicPreview(row,image,size))continue
  const bytes=Buffer.from(await image.arrayBuffer())
  if(bytes.length!==size)continue
  const codec={png:'png',jpg:'mjpeg',webp:'webp'}[formatOf(bytes)]
  if(!codec)continue
  const compressed=execFileSync(ffmpeg,['-nostdin','-v','error','-protocol_whitelist','pipe','-max_pixels','25000000',
   '-f','image2pipe','-c:v',codec,'-i','pipe:0','-map_metadata','-1','-frames:v','1','-vf',
   'scale=min(1280\\,iw):min(1280\\,ih):force_original_aspect_ratio=decrease:flags=lanczos',
   '-c:v','libwebp','-quality','91','-f','webp','pipe:1'],{input:bytes,windowsHide:true,timeout:12000,maxBuffer:maxBytes})
  if(formatOf(compressed)!=='webp'||compressed.length>bytes.length*.85)continue
  const path='/catalog-preview/'+filename(compressed).slice(8)
  await mkdir(join(root,'catalog-preview'),{recursive:true})
  await atomic(join(root,path),compressed)
  previews[url]=path
  index.details[row.id]=path
 }
 const hints=rows.map(row=>previews[cover(row)]||index.files[cover(row)]).filter(Boolean)
 if(hints.length)index.shelves.all=hints.slice(0,3)
 for(const row of rows){
  const path=previews[cover(row)]
  if(!path)continue
  const key=row.categoryId
  const first=rows.filter(item=>item.categoryId===key).map(item=>previews[cover(item)]||index.files[cover(item)])
  index.shelves[key]=[...new Set([...first,...index.shelves[key]||[]].filter(Boolean))].slice(0,3)
 }
 console.log('Public first-page previews: '+Object.keys(previews).length)
}

export async function publishImages(root){
 const index=await readIndex()
 if(!index)return null
 const files=new Set(Object.values(index.files))
 if(!Object.keys(index.files).every(publicImage)||![...files].every(p=>asset.test(p))||
    !Object.values(index.details).every(p=>files.has(p))||!Object.values(index.shelves).every(list=>list.length<=3&&list.every(p=>files.has(p))))throw Error('Invalid image index')
 for(const path of files){
  const bytes=await readFile(join(directory,path.slice(8)))
  if(filename(bytes)!==path)throw Error('Stale catalog image')
  await atomic(join(root,path),bytes)
 }
 if(process.env.CAMPUS_FFMPEG){
  try{await firstPage(root,index,process.env.CAMPUS_FFMPEG)}
  catch(error){console.warn('Preview generation unavailable:',error.message.slice(0,110))}
 }
 return index
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await prepare()
