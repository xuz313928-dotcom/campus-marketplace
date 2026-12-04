#!/usr/bin/env python3
"""Distil a real external URL classifier; never manufactures campus review labels."""
import hashlib,importlib.util,json,os,subprocess,zipfile
from pathlib import Path
import numpy as np,pandas as pd,scipy.sparse as sp,joblib
from sklearn.feature_extraction.text import TfidfVectorizer,HashingVectorizer
from sklearn.linear_model import LogisticRegression,SGDClassifier
ROOT=Path(__file__).resolve().parents[1];RUNTIME=ROOT/'cloudflare/.runtime/external-url-risk/phresh';SEED=20261204
spec=importlib.util.spec_from_file_location('url_v1',ROOT/'scripts/train-url-risk.py');v1=importlib.util.module_from_spec(spec);spec.loader.exec_module(v1);common=v1.common

def extract(urls):
 result=[]
 for start in range(0,len(urls),20000):
  values=[u if '://' in u else 'https://'+u for u in urls[start:start+20000]]
  r=subprocess.run(['node',str(ROOT/'scripts/extract-url-risk-text.mjs')],input=json.dumps(values),capture_output=True,text=True,encoding='utf8',check=True,cwd=ROOT);result.extend(json.loads(r.stdout))
 return result

def choose(y,p,deep,serving=False):
 best=None
 for t in np.linspace(.05,.995,190):
  predicted=p>=t;tp=int((predicted&(y==1)).sum());fp=int((predicted&(y==0)).sum());fn=int((~predicted&(y==1)).sum());tn=int((~predicted&(y==0)).sum());precision=tp/max(1,tp+fp);recall=tp/max(1,tp+fn);fpr=fp/max(1,fp+tn);f1=2*precision*recall/max(1e-15,precision+recall);d=float(predicted[deep].mean()) if deep.sum() else 1.
  eligible=(precision>=.98 and recall>=.1 and fpr<=.001 and d<=.002) if serving else (precision>=.9 and recall>=.5 and f1>=.65 and fpr<=.05 and d<=.05)
  key=(eligible,recall if serving else f1,-fpr,t)
  if best is None or key>best[0]:best=(key,float(t))
 return best[1]

def stable_sigmoid(z):return 1/(1+np.exp(-np.clip(z,-40,40)))
def main():
 marker=RUNTIME/'evaluated-v2.json'
 if marker.exists():raise ValueError('V2 held-out test already consumed; do not tune against it')
 source=json.loads((RUNTIME/'source-manifest.json').read_text());protocol={'version':'PHRESH_URL_DISTILL_V2','sourceRevision':source['protocol']['revision'],'sourceProjectionManifestSha256':common.digest(RUNTIME/'source-manifest.json'),'featureCodeSha256':common.digest(ROOT/'cloudflare/src/url-risk-hashing.mjs'),'parserSha256':common.digest(ROOT/'cloudflare/src/url-risk-features.mjs'),'suffixSha256':common.digest(ROOT/'cloudflare/.runtime/external-url-risk/public_suffix_list.dat'),'selection':'validation only; source native test is evaluated once','sampling':'native train: domain hash <.45, train <.36, validation .36-.45; native test unseen selected development domains','cutoff':'train collection date <2025-09-08; test >=2025-09-08','teacher':'train-only TFIDF char 3-5 grams, 75000 features; logistic C=2','student':{'type':'hashed_char_logistic','dimensions':8192,'ngrams':[3,5],'alphaCandidates':[1e-5,3e-5,1e-4],'iterations':24,'distillationTargets':'0.8 teacher probability + 0.2 original source label'},'classificationGate':{'precision':.9,'recall':.5,'f1':.65,'falsePositiveRate':.05,'deepPathBenignFalsePositiveRate':.05},'servingGate':{'precision':.98,'recall':.1,'falsePositiveRate':.001,'deepPathBenignFalsePositiveRate':.002},'scope':'EXTERNAL_LINK_WARNING_ONLY','temporalLabelAvailabilityKnown':False,'campusDomainValidation':False}
 path=RUNTIME/'protocol-v2.json'
 if path.exists() and json.loads(path.read_text())!=protocol:raise ValueError('Frozen V2 protocol changed')
 common.atomic_json(path,protocol)
 chunks=[]
 for f in source['files']:
  p=RUNTIME/(f['split']+'-'+f['name'])
  if common.digest(p)!=f['projectionSha256']:raise ValueError('Source projection checksum mismatch')
  frame=pd.read_parquet(p,columns=['url','label','sha256','date']);frame['nativeSplit']=f['split'];frame['shard']=f['name'];frame['sourceRow']=np.arange(len(frame));chunks.append(frame)
 frame=pd.concat(chunks,ignore_index=True);del chunks
 if set(frame.label.unique())!={'phish','benign'}:raise ValueError('Unexpected source label')
 print('Extracting actual runtime URL text for '+str(len(frame))+' real source rows',flush=True)
 parsed=extract(frame.url.tolist());valid=[i for i,x in enumerate(parsed) if x is not None];frame=frame.iloc[valid].copy();frame['canonical']=[parsed[i]['canonical'] for i in valid];frame['host']=[parsed[i]['host'] for i in valid];frame['text']=[parsed[i]['text'] for i in valid];del parsed
 conflicting=frame.groupby('canonical').label.nunique();conflicting=set(conflicting[conflicting>1].index);frame=frame[~frame.canonical.isin(conflicting)].drop_duplicates('canonical',keep='first').copy()
 rules=v1.psl_rules();frame['domain']=[v1.registered(h,rules) for h in frame.host];codes=np.asarray([int(hashlib.sha256(('phresh-risk-v2:'+g).encode()).hexdigest()[:8],16)/2**32 for g in frame.domain]);native_train=(frame.nativeSplit=='train').to_numpy()&(pd.to_datetime(frame.date)<pd.Timestamp('2025-09-08')).to_numpy();tr=native_train&(codes<.36);va=native_train&(codes>=.36)&(codes<.45);dev_domains=set(frame.loc[tr|va,'domain']);te=(frame.nativeSplit=='test').to_numpy()&~frame.domain.isin(dev_domains).to_numpy()&(pd.to_datetime(frame.date)>=pd.Timestamp('2025-09-08')).to_numpy();deep=(frame.text.str.split('?',n=1).str[0].str.count('/')>1).to_numpy()&(frame.label=='benign').to_numpy();y=(frame.label=='phish').astype(np.int8).to_numpy();texts=frame.text.to_numpy()
 groups=[set(frame.loc[m,'domain']) for m in [tr,va,te]]
 if any(groups[a]&groups[b] for a,b in [(0,1),(0,2),(1,2)]):raise ValueError('Registered domain leakage')
 counts={n:{'samples':int(m.sum()),'positives':int(y[m].sum()),'negatives':int((m&(y==0)).sum()),'domains':len(groups[i]),'deepPathBenign':int((m&deep).sum())} for i,(n,m) in enumerate(zip(['train','validation','test'],[tr,va,te]))};print(json.dumps({'sourceRows':source['rows'],'cleanUniqueUrls':len(frame),'conflictingUrls':len(conflicting),'splits':counts}),flush=True)
 if min(m['samples'] for m in counts.values())<1000 or counts['test']['deepPathBenign']<1000:raise ValueError('Insufficient independent class/path coverage')
 vector=TfidfVectorizer(analyzer='char',ngram_range=(3,5),max_features=75000,min_df=3,sublinear_tf=True,lowercase=False,dtype=np.float32);xt=vector.fit_transform(texts[tr]);xv=vector.transform(texts[va]);teacher=LogisticRegression(C=2,solver='liblinear',max_iter=180,random_state=SEED).fit(xt,y[tr]);soft=.8*teacher.predict_proba(xt)[:,1]+.2*y[tr];teacher_validation=teacher.predict_proba(xv)[:,1];teacher_t=choose(y[va],teacher_validation,deep[va]);del xt,xv
 hashing=HashingVectorizer(analyzer='char',ngram_range=(3,5),n_features=8192,alternate_sign=False,norm='l2',lowercase=False,dtype=np.float32);ht=hashing.transform(texts[tr]);hv=hashing.transform(texts[va]);two=sp.vstack([ht,ht],format='csr');targets=np.concatenate([np.ones(len(soft),dtype=np.int8),np.zeros(len(soft),dtype=np.int8)]);weights=np.concatenate([soft,1-soft]);best=None
 for alpha in [1e-5,3e-5,1e-4]:
  student=SGDClassifier(loss='log_loss',alpha=alpha,max_iter=24,tol=1e-4,random_state=SEED,shuffle=True,average=True).fit(two,targets,sample_weight=weights)
  p=student.predict_proba(hv)[:,1];t=choose(y[va],p,deep[va]);m=common.metrics(y[va],p,t);df=float((p[deep[va]]>=t).mean());good=m['precision']>=.9 and m['recall']>=.5 and m['f1']>=.65 and m['falsePositiveRate']<=.05 and df<=.05;key=(good,m['f1'],-m['falsePositiveRate']);print(json.dumps({'alpha':alpha,'validation':m,'deepPathFalsePositiveRate':df}),flush=True)
  if best is None or key>best[0]:best=(key,student,m,df)
 del ht,hv,two
 student=best[1];pv=student.predict_proba(hashing.transform(texts[va]))[:,1];serve_t=choose(y[va],pv,deep[va],True);serving_val=common.metrics(y[va],pv,serve_t);serving_deep_val=float((pv[deep[va]]>=serve_t).mean())
 common.atomic_json(RUNTIME/'selection-v2.json',{'protocolSha256':common.digest(path),'classificationThreshold':best[2]['threshold'],'servingThreshold':serve_t,'validation':best[2],'servingValidation':serving_val,'selectedBeforeTest':True});joblib.dump({'teacher':teacher,'vectorizer':vector,'student':student},RUNTIME/'selection-v2.joblib')
 common.atomic_json(marker,{'protocolSha256':common.digest(path),'startedAt':common.utcnow()})
 he=hashing.transform(texts[te]);pe=student.predict_proba(he)[:,1];test=common.metrics(y[te],pe,best[2]['threshold']);serving=common.metrics(y[te],pe,serve_t);deep_test=float((pe[deep[te]]>=best[2]['threshold']).mean());deep_serve=float((pe[deep[te]]>=serve_t).mean());teacher_test=common.metrics(y[te],teacher.predict_proba(vector.transform(texts[te]))[:,1],teacher_t)
 def class_ok(m,d):return m['precision']>=.9 and m['recall']>=.5 and m['f1']>=.65 and m['falsePositiveRate']<=.05 and d<=.05
 def serve_ok(m,d):return m['precision']>=.98 and m['recall']>=.1 and m['falsePositiveRate']<=.001 and d<=.002
 failures=[]
 if not class_ok(best[2],best[3]) or not class_ok(test,deep_test):failures.append('independent_classification_metrics')
 if not serve_ok(serving_val,serving_deep_val) or not serve_ok(serving,deep_serve):failures.append('low_false_alarm_warning_metrics')
 report={'validation':best[2],'test':test,'teacherTest':teacher_test,'servingValidation':serving_val,'servingTest':serving,'deepPathBenign':{'validationSamples':int((va&deep).sum()),'testSamples':int((te&deep).sum()),'classificationFalsePositiveRate':deep_test,'servingFalsePositiveRate':deep_serve},'release':{'passed':not failures,'failures':failures},'testEvaluations':1,'registeredDomainOverlap':0,'temporalLabelAvailabilityKnown':False,'campusDomainValidationAvailable':False}
 model={'type':'hashed_char_logistic','hashDimensions':8192,'ngramMin':3,'ngramMax':5,'normalization':'l2','weights':student.coef_[0].astype(float).tolist(),'intercept':float(student.intercept_[0]),'threshold':serve_t}
 # 120 actual held-out source annotations and an independently reproducible row identifier.
 positions=np.linspace(0,int(te.sum())-1,120,dtype=int);test_frame=frame.loc[te];audit=[];verification=[]
 for index,j in enumerate(positions):
  r=test_frame.iloc[j];audit.append({'sourceSplit':r.nativeSplit,'sourceShard':r.shard,'sourceRow':int(r.sourceRow),'sourceSampleId':r.sha256,'label':int(y[te][j]),'labelSource':'ORIGINAL_PHRESHPHISH_ANNOTATION','partition':'test','score':float(pe[j])})
  if index in [0,59,119]:verification.append({'text':r.text,'score':float(pe[j])})
 bundle={'schemaVersion':2,'sourceType':'PHRESHPHISH_URL_RISK_V2','scope':'EXTERNAL_LINK_WARNING_ONLY','labelSource':'ORIGINAL_PHRESHPHISH_ANNOTATION','landingUrl':'https://huggingface.co/datasets/phreshphish/phreshphish','license':'CC BY 4.0','citation':'Dalton et al. (2025/2026), PhreshPhish, arXiv:2507.10854','trainedAt':common.utcnow(),'dataset':{'rawRows':source['rows'],'cleanUniqueUrls':len(frame),'splits':counts,'sourceVerificationRows':120},'sourceRevision':source['protocol']['revision'],'sourceProjectionManifestSha256':common.digest(RUNTIME/'source-manifest.json'),'protocol':protocol,'report':report,'model':model,'verification':verification}
 common.atomic_json(RUNTIME/'model-bundle-v2.json',bundle,compact=True);common.atomic_json(RUNTIME/'source-verification-v2.json',{'sourceRevision':bundle['sourceRevision'],'checks':120,'humanCampusReviews':0,'rows':audit});common.atomic_json(marker,{'protocolSha256':common.digest(path),'completedAt':common.utcnow(),'report':report});print(json.dumps({'report':report,'artifactBytes':(RUNTIME/'model-bundle-v2.json').stat().st_size,'sourceVerificationRows':120}),flush=True)
if __name__=='__main__':main()
