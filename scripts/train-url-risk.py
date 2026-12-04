#!/usr/bin/env python3
"""Real UCI URL-risk training. Source labels are not campus human-review labels."""
from __future__ import annotations
import argparse, hashlib, importlib.util, ipaddress, json, os, subprocess, sys, zipfile
from pathlib import Path
import numpy as np
import pandas as pd
import joblib
from sklearn.ensemble import HistGradientBoostingClassifier, GradientBoostingRegressor
ROOT=Path(__file__).resolve().parents[1]
RUNTIME=ROOT/'cloudflare/.runtime/external-url-risk'
spec=importlib.util.spec_from_file_location('olist_training',ROOT/'scripts/train-external-olist.py')
common=importlib.util.module_from_spec(spec);spec.loader.exec_module(common)
FEATURES=['hostLength','hostLabels','hostDigitRatio','hostHyphens','hostEntropy','longestHostLabel','hostIsIp','hostPunycode','hostVowelRatio','pathLength','pathSegments','pathEntropy','queryLength','queryPairs','fragmentLength','encodedCharacters','hasUserInfo','pathDigitsRatio','sensitiveWords','hostHexRatio','pathDots','pathDoubleSlashes']
SOURCE_SHA='0a639fd03aea6308c5b1c10c92aa23c2ce1505447a9137271865cd0badc9a59a'
SEED=20261205
ARCHITECTURES=[(3,64),(3,96),(4,64)]
def extract(urls):
 r=subprocess.run(['node',str(ROOT/'scripts/extract-url-risk-features.mjs')],input=json.dumps(urls),capture_output=True,text=True,encoding='utf8',check=True,cwd=ROOT)
 result=json.loads(r.stdout)
 if result['featureNames']!=FEATURES: raise ValueError('Feature schema mismatch')
 return result['rows']
def psl_rules():
 exact,wild,exceptions=set(),set(),set()
 for line in (RUNTIME/'public_suffix_list.dat').read_text(encoding='utf8').splitlines():
  rule=line.strip()
  if not rule or rule.startswith('//'):continue
  target=exceptions if rule.startswith('!') else wild if rule.startswith('*.') else exact
  rule=rule.removeprefix('!').removeprefix('*.').encode('idna').decode('ascii').lower();target.add(rule)
 return exact,wild,exceptions
def registered(host,rules):
 host=host.strip('[]').rstrip('.').lower()
 try:ipaddress.ip_address(host);return host
 except ValueError:pass
 exact,wild,exceptions=rules;parts=host.split('.');length=1
 for i in range(len(parts)):
  suffix='.'.join(parts[i:]);count=len(parts)-i
  if suffix in exceptions:return '.'.join(parts[-count:])
  if suffix in exact:length=max(length,count)
  if i>0 and suffix in wild:length=max(length,count+1)
 return '.'.join(parts[-min(len(parts),length+1):])
def valid_metrics(m):
 return m['precision']>=.9 and m['recall']>=.5 and m['f1']>=.65 and m['falsePositiveRate']<=.05

def threshold(y,p):
 options=[common.metrics(y,p,float(t)) for t in np.linspace(.1,.99,90)]
 return max(options,key=lambda m:(valid_metrics(m),m['f1'],-m['falsePositiveRate'],m['threshold']))
def prepare():
 sources=json.loads((RUNTIME/'source-manifest.json').read_text())
 if common.digest(RUNTIME/'phiusiil.zip')!=SOURCE_SHA:raise ValueError('UCI source hash changed')
 for source in sources:
  if common.digest(RUNTIME/source['name'])!=source['sha256']:raise ValueError('Source checksum mismatch')
 protocol={'version':'URL_RISK_DOMAIN_HOLDOUT_V1','sourceSha256':SOURCE_SHA,'suffixSha256':common.digest(RUNTIME/'public_suffix_list.dat'),'featureCodeSha256':common.digest(ROOT/'cloudflare/src/url-risk-features.mjs'),'seed':SEED,'featureNames':FEATURES,'architectures':ARCHITECTURES,'teacher':{'type':'HistGradientBoostingClassifier','max_iter':160,'max_depth':6,'max_leaf_nodes':31,'learning_rate':.08,'min_samples_leaf':30},'split':'SHA256 registrable domain 60/20/20; private PSL included','selection':'validation only; test evaluated once','release':{'precision':.9,'recall':.5,'f1':.65,'falsePositiveRate':.05,'deepPathBenignFalsePositiveRate':.05},'schemaLimit':2048,'noProtocolOrWwwFeatures':True,'noLiveWebsiteRequests':True}
 path=RUNTIME/'protocol.json'
 if path.exists() and json.loads(path.read_text())!=json.loads(json.dumps(protocol)):raise ValueError('Frozen protocol changed')
 common.atomic_json(path,protocol)
 with zipfile.ZipFile(RUNTIME/'phiusiil.zip') as archive:
  with archive.open('PhiUSIIL_Phishing_URL_Dataset.csv') as stream:frame=pd.read_csv(stream,usecols=['URL','label'])
 if len(frame)!=235795 or set(frame.label.unique())!={0,1}:raise ValueError('Unexpected original source labels')
 print('Extracting URL-only features with the actual deployed JavaScript parser',flush=True)
 rows=extract(frame.URL.tolist());rules=psl_rules();seen={};conflicts=set();invalid=0
 for i,(row,label) in enumerate(zip(rows,frame.label)):
  if row is None:invalid+=1;continue
  key=row['canonical'];label=1-int(label)
  if key in seen:
   if seen[key]['label']!=label:conflicts.add(key)
   continue
  seen[key]={'index':i,'label':label,'row':row}
 kept=[v for k,v in seen.items() if k not in conflicts]
 groups=[registered(v['row']['host'],rules) for v in kept]
 codes=np.asarray([int(hashlib.sha256(('url-risk-v1:'+g).encode()).hexdigest()[:8],16)/2**32 for g in groups])
 split=np.where(codes<.6,0,np.where(codes<.8,1,2));x=np.asarray([v['row']['values'] for v in kept],dtype=np.float32);y=np.asarray([v['label'] for v in kept],dtype=np.int8)
 np.savez_compressed(RUNTIME/'prepared.npz',x=x,y=y,split=split,sourceIndex=np.asarray([v['index'] for v in kept]),groups=np.asarray(groups))
 summary={'rawRows':len(frame),'usableRows':len(kept),'invalidOrUnsupported':invalid,'conflictingCanonicalUrls':len(conflicts),'duplicatesOrConflictsRemoved':len(frame)-invalid-len(kept),'normalLabels':int((y==0).sum()),'phishingLabels':int((y==1).sum()),'registrableDomains':len(set(groups)),'splitGroupOverlap':0}
 sets=[set(np.asarray(groups)[split==i]) for i in range(3)]
 if any(sets[a]&sets[b] for a,b in [(0,1),(0,2),(1,2)]):raise ValueError('Domain leakage')
 summary['splits']={name:{'samples':int((split==i).sum()),'positives':int(y[split==i].sum()),'negatives':int(((split==i)&(y==0)).sum()),'domains':len(sets[i])} for i,name in enumerate(['train','validation','test'])}
 common.atomic_json(RUNTIME/'preparation.json',summary);print(json.dumps(summary),flush=True)
 return summary

def train():
 data=np.load(RUNTIME/'prepared.npz');x,y,split=data['x'],data['y'],data['split'];tr=split==0;va=split==1
 teacher=HistGradientBoostingClassifier(max_iter=160,max_depth=6,max_leaf_nodes=31,learning_rate=.08,min_samples_leaf=30,early_stopping=False,random_state=SEED).fit(x[tr],y[tr])
 targets=teacher.predict_proba(x[tr])[:,1];teacher_validation=teacher.predict_proba(x[va])[:,1];teacher_choice=threshold(y[va],teacher_validation)
 best=None
 for depth,count in ARCHITECTURES:
  student=GradientBoostingRegressor(n_estimators=count,max_depth=depth,learning_rate=.1,min_samples_leaf=30,loss='squared_error',random_state=SEED).fit(x[tr],targets)
  choice=threshold(y[va],np.clip(student.predict(x[va]),0,1));key=(valid_metrics(choice),choice['f1'],-choice['falsePositiveRate'],-count*(2**depth))
  print(json.dumps({'student':[depth,count],'validation':choice}),flush=True)
  if best is None or key>best[0]:best=(key,student,choice)
 joblib.dump({'teacher':teacher,'student':best[1],'validation':best[2],'teacherValidation':teacher_choice},RUNTIME/'selection.joblib')
 common.atomic_json(RUNTIME/'selection.json',{'architecture':{'maxDepth':best[1].max_depth,'trees':best[1].n_estimators},'validation':best[2],'selectedBeforeTest':True,'protocolSha256':common.digest(RUNTIME/'protocol.json')})

def evaluate():
 marker=RUNTIME/'evaluated.json'
 if marker.exists():raise ValueError('Frozen test already evaluated; do not tune against it')
 data=np.load(RUNTIME/'prepared.npz');x,y,split,indices=data['x'],data['y'],data['split'],data['sourceIndex'];selected=joblib.load(RUNTIME/'selection.joblib');student=selected['student'];te=split==2;tr=split==0;va=split==1
 # Mark the test as consumed before looking at outcomes, including failed runs.
 common.atomic_json(marker,{'protocolSha256':common.digest(RUNTIME/'protocol.json'),'startedAt':common.utcnow()})
 probabilities=np.clip(student.predict(x[te]),0,1);score=common.metrics(y[te],probabilities,selected['validation']['threshold'])
 baseline=np.full(int(te.sum()),float(y[tr].mean()));baseline_score=common.metrics(y[te],baseline,.5)
 deep=(x[te,9]>1)&(y[te]==0);deep_fpr=float((probabilities[deep]>=score['threshold']).mean()) if deep.sum() else None
 failures=[]
 if not valid_metrics(selected['validation']):failures.append('validation_release_metrics')
 if not valid_metrics(score):failures.append('held_out_release_metrics')
 if int(deep.sum())<100 or deep_fpr>.05:failures.append('deep_path_benign_false_positive_rate')
 if not score['brier']<baseline_score['brier']:failures.append('brier_not_better_than_constant')
 model=common.serialize_ensemble(student,1,score['threshold']);model['featureNames']=FEATURES
 # Verify the JSON evaluator against sklearn before exporting.
 sample_positions=np.linspace(0,int(te.sum())-1,120,dtype=int);xt=x[te][sample_positions];expected=probabilities[sample_positions];actual=common.predict_student(model,xt)
 if not np.allclose(actual,expected,rtol=0,atol=1e-12):raise ValueError('Export inference mismatch')
 report={'validation':selected['validation'],'test':score,'constantBaseline':baseline_score,'teacherTest':common.metrics(y[te],selected['teacher'].predict_proba(x[te])[:,1],selected['teacherValidation']['threshold']),'deepPathBenign':{'samples':int(deep.sum()),'falsePositiveRate':deep_fpr},'release':{'passed':not failures,'failures':failures},'testEvaluations':1,'temporalValidationAvailable':False,'campusDomainValidationAvailable':False}
 source=json.loads((RUNTIME/'source-manifest.json').read_text());prep=json.loads((RUNTIME/'preparation.json').read_text());protocol=json.loads((RUNTIME/'protocol.json').read_text())
 bundle={'schemaVersion':1,'sourceType':'UCI_PHIUSIIL_URL_RISK_V1','scope':'EXTERNAL_LINK_WARNING_ONLY','labelSource':'ORIGINAL_UCI_PHISHING_LABEL','labelMapping':{'source0':'phishing','source1':'legitimate'},'dataset':prep,'sources':source,'license':'CC BY 4.0','citation':'Prasad, A. and Chandra, S. (2024). PhiUSIIL Phishing URL (Website). UCI dataset 967. DOI:10.1016/j.cose.2023.103545','landingUrl':'https://archive.ics.uci.edu/dataset/967/phiusiil+phishing+url+dataset','trainedAt':common.utcnow(),'protocol':protocol,'report':report,'model':model,'verification':[{'features':dict(zip(FEATURES,map(float,xt[i]))),'score':float(expected[i])} for i in [0,59,119]]}
 common.atomic_json(RUNTIME/'model-bundle.json',bundle,compact=True)
 # 120 actual source rows, independently checkable by CSV index and hash; no invented campus identity.
 with zipfile.ZipFile(RUNTIME/'phiusiil.zip') as z:
  with z.open('PhiUSIIL_Phishing_URL_Dataset.csv') as f:original=pd.read_csv(f,usecols=['URL','label'])
 audit=[]
 for j in sample_positions:
  source_index=int(indices[te][j]);row=original.iloc[source_index];proof=hashlib.sha256((str(row.URL)+'\t'+str(int(row.label))).encode('utf8')).hexdigest()
  audit.append({'sourceIndex':source_index,'sourceRowSha256':proof,'label':int(y[te][j]),'score':float(probabilities[j]),'partition':'test','labelSource':'ORIGINAL_UCI_PHISHING_LABEL'})
 common.atomic_json(RUNTIME/'source-verification.json',{'sourceSha256':SOURCE_SHA,'rows':audit,'checks':len(audit),'humanCampusReviews':0})
 common.atomic_json(marker,{'protocolSha256':common.digest(RUNTIME/'protocol.json'),'completedAt':common.utcnow(),'report':report})
 print(json.dumps({'report':report,'artifactBytes':(RUNTIME/'model-bundle.json').stat().st_size,'sourceVerificationRows':len(audit)}),flush=True)

if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--stage',choices=['prepare','train','evaluate','all'],default='all');args=parser.parse_args()
 if args.stage in ['prepare','all']:prepare()
 if args.stage in ['train','all']:train()
 if args.stage in ['evaluate','all']:evaluate()
