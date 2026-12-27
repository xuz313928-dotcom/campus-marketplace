import {test} from 'node:test'
import assert from 'node:assert/strict'
import {publicImage,buildIndex,formatOf,publicPreview} from '../scripts/catalog-images.mjs'

const photo='https://cdn.dummyjson.com/product-images/tablets/ipad-mini/1.webp'
const book='https://covers.openlibrary.org/b/id/2536428-L.jpg'
const wiki='https://thumb.wikimedia.org/wikipedia/commons/thumb/7/79/Bike.jpg/960px-Bike.jpg?utm_source=commons.wikimedia.org'
const file='/assets/catalog-'+'f'.repeat(32)+'.webp'
test('只接收商品目录使用的公开图片地址，不下载业务上传、带凭证地址或任意站点',()=>{
 for(const src of [photo,book,wiki])assert.ok(publicImage(src))
 for(const src of ['/api/uploads/x.png','/private/x','https://cdn.dummyjson.com.evil.test/1.webp',photo+'?token=x',photo.replace('cdn','login@cdn'),photo.replace('ipad-mini','..'),wiki+'&key=X',book.replace('.jpg','.html'),null])assert.equal(publicImage(src),false)
})
test('按公开路径构建首屏提示，未批准或未下载的图片不在映射内',()=>{
 const rows=[{id:1,status:'APPROVED',categoryId:3,coverImage:photo},{id:2,status:'PENDING',categoryId:3,images:[book]},{id:3,status:'APPROVED',categoryId:4,images:[wiki]}]
 const index=buildIndex(rows,new Map([[photo,file],[book,file]]))
 assert.deepEqual(index.files,{[photo]:file})
 assert.deepEqual(index.details,{'1':file})
 assert.deepEqual(index.shelves,{all:[file],'3':[file]})
})
test('只有公开、已批准且较大的站内商品图可以制作当期预览',()=>{
 const url='/api/uploads/420a88db-10de-4a7c-97ca-b4b7685361ea.png'
 const row={status:'APPROVED',coverImage:url}
 const res=new Response(null,{headers:{'cache-control':'public, max-age=86400','content-type':'image/png','content-length':'1180123'}})
 assert.ok(publicPreview(row,res))
 assert.ok(!publicPreview({...row,status:'PENDING'},res))
 assert.ok(!publicPreview({...row,coverImage:'https://example.com'+url},res))
 for(const change of [{'Cache-Control':'private, no-store'},{'Content-Type':'text/html'},{'Content-Length':'2000'}]){
  const headers=new Headers(res.headers)
  for(const [k,v] of Object.entries(change))headers.set(k,v)
  assert.ok(!publicPreview(row,new Response(null,{headers})))
 }
})

test('拒绝被误当作图片的错误页面与过小的文件',()=>{
 assert.equal(formatOf(Buffer.from('<html>missing image</html>')),null)
 assert.equal(formatOf(Buffer.from('RIFF')),null)
})
