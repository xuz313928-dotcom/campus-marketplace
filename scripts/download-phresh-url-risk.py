#!/usr/bin/env python3
"""Fetch only URL, label, date and row ID from original PhreshPhish Parquet shards."""
import concurrent.futures, hashlib, io, json, os, threading
from pathlib import Path
import requests
import pyarrow as pa
import pyarrow.parquet as pq
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'cloudflare/.runtime/external-url-risk/phresh'
REPO='phreshphish/phreshphish';COUNTS={'train':100,'test':40}
local=threading.local()
def session():
 if not hasattr(local,'s'):local.s=requests.Session()
 return local.s
def atomic(path,data):
 path=Path(path);path.parent.mkdir(parents=True,exist_ok=True);temp=path.with_suffix(path.suffix+'.tmp');temp.write_text(json.dumps(data,indent=2),encoding='utf8');json.loads(temp.read_text());os.replace(temp,path)
class RangeReader(io.RawIOBase):
 def __init__(self,url,size):self.url=url;self.size=size;self.pos=0;self.downloaded=0;self.cache=[]
 def readable(self):return True
 def seekable(self):return True
 def tell(self):return self.pos
 def seek(self,offset,whence=0):self.pos=offset if whence==0 else self.pos+offset if whence==1 else self.size+offset;return self.pos
 def fetch(self,start,end):
  r=session().get(self.url,headers={'Range':f'bytes={start}-{end-1}'},timeout=(20,45));r.raise_for_status()
  if r.status_code!=206 or not r.headers.get('Content-Range','').startswith(f'bytes {start}-'):raise ValueError('Server did not preserve byte-range projection')
  b=r.content
  if len(b)!=end-start:raise ValueError('Range length mismatch')
  self.downloaded+=len(b);self.cache.append((start,b));return b
 def read(self,n=-1):
  n=self.size-self.pos if n<0 else min(n,self.size-self.pos)
  if n<=0:return b''
  start,end=self.pos,self.pos+n
  for offset,b in self.cache:
   if offset<=start and end<=offset+len(b):self.pos=end;return b[start-offset:end-offset]
  b=self.fetch(start,end);self.pos=end;return b

def acquire(item,revision):
 split=item['split'];name=item['filename'];dest=OUT/(split+'-'+name);proof=dest.with_suffix('.source.json')
 if dest.exists():
  meta=json.loads(proof.read_text());actual=hashlib.sha256(dest.read_bytes()).hexdigest()
  if meta['projectionSha256']!=actual or meta['revision']!=revision:raise ValueError('Projection cache provenance mismatch')
  return meta
 url=item['url'].replace('refs%2Fconvert%2Fparquet',revision)+'?download=true';reader=RangeReader(url,item['size']);parquet=pq.ParquetFile(reader)
 selected=['sha256','url','label','date'];starts=[];ends=[]
 for group in range(parquet.metadata.num_row_groups):
  row=parquet.metadata.row_group(group)
  for col in range(row.num_columns):
   chunk=row.column(col)
   if chunk.path_in_schema in selected:
    start=min(p for p in [chunk.dictionary_page_offset,chunk.data_page_offset] if p is not None and p>=0);starts.append(start);ends.append(start+chunk.total_compressed_size)
 if max(ends)-min(starts)>8*1024*1024:raise ValueError('Projected column span unexpectedly large; refusing HTML download')
 reader.fetch(min(starts),max(ends));table=parquet.read(columns=selected)
 if set(table.column_names)!=set(selected):raise ValueError('Projection schema mismatch')
 temp=dest.with_suffix('.parquet.tmp');pq.write_table(table,temp,compression='zstd');os.replace(temp,dest)
 meta={'repository':REPO,'revision':revision,'sourceUrl':url,'split':split,'name':name,'originalFileBytes':item['size'],'downloadedBytes':reader.downloaded,'rows':table.num_rows,'projectionBytes':dest.stat().st_size,'projectionSha256':hashlib.sha256(dest.read_bytes()).hexdigest(),'columns':selected}
 atomic(proof,meta);return meta

def main():
 OUT.mkdir(parents=True,exist_ok=True)
 meta=session().get('https://huggingface.co/api/datasets/'+REPO+'/revision/refs%2Fconvert%2Fparquet',timeout=30);meta.raise_for_status();revision=meta.json()['sha']
 r=session().get('https://datasets-server.huggingface.co/parquet',params={'dataset':REPO},timeout=30);r.raise_for_status();all_files=r.json()['parquet_files']
 selected=[]
 for split,count in COUNTS.items():selected.extend(sorted([x for x in all_files if x['split']==split],key=lambda x:x['filename'])[:count])
 protocol={'repository':REPO,'revision':revision,'shards':COUNTS,'columns':['sha256','url','label','date'],'sampling':'fixed first N shards, no label or model-score selection','htmlDownloaded':False}
 p=OUT/'acquisition-protocol.json'
 if p.exists() and json.loads(p.read_text())!=protocol:raise ValueError('Acquisition protocol changed')
 atomic(p,protocol)
 with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
  futures=[pool.submit(acquire,x,revision) for x in selected];results=[]
  for i,f in enumerate(futures):
   results.append(f.result())
   if (i+1)%20==0:print(json.dumps({'completedShards':i+1,'totalShards':len(selected)}),flush=True)
 atomic(OUT/'source-manifest.json',{'protocol':protocol,'files':results,'downloadedBytes':sum(x['downloadedBytes'] for x in results),'rows':sum(x['rows'] for x in results)})
 print(json.dumps({'downloadedBytes':sum(x['downloadedBytes'] for x in results),'rows':sum(x['rows'] for x in results),'shards':len(results)}),flush=True)
if __name__=='__main__':main()
