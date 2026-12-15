import {createServer} from 'node:http'
import {layoutFixture} from './layout-fixture.mjs'

// Native Safari cannot use Playwright's route interception. Serve the same
// compiled worker and in-memory DB on loopback, with no outbound page requests.
export async function isolatedSite(probe){
 const fixture=await layoutFixture()
 const server=createServer(async(req,res)=>{
  try{
   const base='http://127.0.0.1:'+server.address().port
   const url=new URL(req.url,base)
   if(req.headers.host!==new URL(base).host||url.origin!==base||!['GET','HEAD'].includes(req.method)){
    res.writeHead(403).end()
    return
   }
   if(probe?.receive(url,req,res))return
   const request=new Request(fixture.origin+url.pathname+url.search,{headers:req.headers,method:req.method})
   const response=await fixture.dispatch(request)
   const headers=Object.fromEntries(response.headers)
   headers['content-security-policy']="default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'"
   res.writeHead(response.status,headers)
   if(probe&&['/','/admin/'].includes(url.pathname)){
    res.end((await response.text()).replace('</body>',probe.script(fixture.admin)+'</body>'))
   }else res.end(Buffer.from(await response.arrayBuffer()))
  }catch{res.writeHead(500).end()}
 })
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
 return {origin:'http://127.0.0.1:'+server.address().port,admin:fixture.admin,close(){
  server.close()
  server.closeAllConnections()
  fixture.close()
 }}
}
