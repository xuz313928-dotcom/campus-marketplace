#!/usr/bin/env python3
"""Recalibrate fixed distilled weights. V2's failed test becomes development data.

Final confirmation uses only previously untouched registered domains. It is a
domain generalization test, NOT another future/time test or campus adjudication.
"""
import hashlib, importlib.util, json
from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import HashingVectorizer

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('phresh', ROOT/'scripts/train-phresh-url-risk.py')
p = importlib.util.module_from_spec(spec); spec.loader.exec_module(p)
R = p.RUNTIME; common = p.common

def predict(model, texts):
    vector = HashingVectorizer(analyzer='char', ngram_range=(3,5), n_features=8192,
                              alternate_sign=False, norm='l2', lowercase=False, dtype=np.float32)
    weights = np.asarray(model['weights'])
    return np.concatenate([p.stable_sigmoid(vector.transform(texts[i:i+2048]) @ weights + model['intercept'])
                           for i in range(0, len(texts), 2048)])

def select(y, scores, deep, serving):
    best = None
    for threshold in np.arange(.05, .9996, .0005):
        predicted = scores >= threshold
        tp = int((predicted & (y == 1)).sum()); fp = int((predicted & (y == 0)).sum())
        recall = tp / max(1, int(y.sum())); precision = tp / max(1, tp+fp)
        fpr = fp / max(1, int((y == 0).sum())); d = float(predicted[deep].mean())
        f1 = 2*recall*precision / max(1e-15, recall+precision)
        # Stricter selection margins; the original release gates remain unchanged.
        eligible = (precision >= .98 and recall >= .1 and fpr <= .0002 and d <= .0004) if serving else (
            precision >= .9 and recall >= .5 and f1 >= .65 and fpr <= .035 and d <= .035)
        key = (eligible, recall if serving else f1, -fpr)
        if best is None or key > best[0]: best = (key, float(threshold))
    if not best[0][0]: raise ValueError('No threshold meets the frozen selection margin')
    return best[1]

def main():
    marker = R/'evaluated-v3.json'
    if marker.exists(): raise ValueError('V3 confirmation already consumed')
    source = json.loads((R/'source-manifest.json').read_text())
    prior = json.loads((R/'model-bundle-v2.json').read_text())
    protocol = {'version':'PHRESH_URL_CALIBRATION_V3', 'sourceRevision': source['protocol']['revision'],
                'fixedWeightsSha256':common.digest(R/'model-bundle-v2.json'),
                'previousTestReusedAsCalibration':True,
                'finalTest':'native train domains hash >=.45, excluding ALL prior development AND V2 test domains',
                'thresholdSelection':'old validation and failed V2 test pooled; FPR margins .035 classification / .0002 warning',
                'classificationGate':prior['protocol']['classificationGate'],
                'servingGate':prior['protocol']['servingGate'],
                'temporalForwardValidation':False, 'campusDomainValidation':False,
                'scope':'EXTERNAL_LINK_WARNING_ONLY'}
    path = R/'protocol-v3.json'
    if path.exists() and json.loads(path.read_text()) != protocol: raise ValueError('Frozen protocol changed')
    common.atomic_json(path, protocol)
    frames = []
    for file in source['files']:
        filename = R/(file['split']+'-'+file['name'])
        if common.digest(filename) != file['projectionSha256']: raise ValueError('Source checksum changed')
        frame = pd.read_parquet(filename, columns=['url','label','sha256','date'])
        frame['nativeSplit'] = file['split']; frame['shard'] = file['name']; frame['sourceRow'] = np.arange(len(frame))
        frames.append(frame)
    frame = pd.concat(frames, ignore_index=True); del frames
    parsed = p.extract(frame.url.tolist()); valid = [i for i,r in enumerate(parsed) if r]
    frame = frame.iloc[valid].copy(); frame['canonical'] = [parsed[i]['canonical'] for i in valid]
    frame['host'] = [parsed[i]['host'] for i in valid]; frame['text'] = [parsed[i]['text'] for i in valid]; del parsed
    conflict = frame.groupby('canonical').label.nunique(); conflict = set(conflict[conflict>1].index)
    frame = frame[~frame.canonical.isin(conflict)].drop_duplicates('canonical', keep='first').copy()
    rules = p.v1.psl_rules(); frame['domain'] = [p.v1.registered(h, rules) for h in frame.host]
    codes = np.asarray([int(hashlib.sha256(('phresh-risk-v2:'+g).encode()).hexdigest()[:8],16)/2**32 for g in frame.domain])
    native_train = (frame.nativeSplit=='train').to_numpy() & (pd.to_datetime(frame.date)<pd.Timestamp('2025-09-08')).to_numpy()
    train = native_train & (codes<.36); oldval = native_train & (codes>=.36) & (codes<.45)
    dev_domains = set(frame.loc[train|oldval,'domain'])
    oldtest = (frame.nativeSplit=='test').to_numpy() & ~frame.domain.isin(dev_domains).to_numpy() & (pd.to_datetime(frame.date)>=pd.Timestamp('2025-09-08')).to_numpy()
    used_domains = set(frame.loc[train|oldval|oldtest,'domain'])
    test = native_train & (codes>=.45) & ~frame.domain.isin(used_domains).to_numpy()
    calibration = oldval | oldtest
    if int(test.sum())<10000: raise ValueError('Not enough untouched confirmation rows')
    groups = [set(frame.loc[m,'domain']) for m in [train, calibration, test]]
    if any(groups[a]&groups[b] for a,b in [(0,1),(0,2),(1,2)]): raise ValueError('Domain leakage')
    y = (frame.label=='phish').to_numpy().astype(np.int8)
    deep = (frame.text.str.split('?',n=1).str[0].str.count('/')>1).to_numpy() & (y==0)
    counts = {name:{'samples':int(m.sum()),'positives':int(y[m].sum()),'negatives':int((m&(y==0)).sum()),
                    'domains':len(groups[i]),'deepPathBenign':int((m&deep).sum())}
              for i,(name,m) in enumerate(zip(['train','calibration','test'],[train,calibration,test]))}
    print(json.dumps({'splits':counts}), flush=True)
    pc = predict(prior['model'], frame.loc[calibration,'text'].to_numpy())
    ct = select(y[calibration],pc,deep[calibration],False); st = select(y[calibration],pc,deep[calibration],True)
    common.atomic_json(R/'selection-v3.json', {'classificationThreshold':ct,'servingThreshold':st,'selectedBeforeFinalTest':True,'protocolSha256':common.digest(path)})
    common.atomic_json(marker, {'startedAt':common.utcnow(),'protocolSha256':common.digest(path)})
    pt = predict(prior['model'],frame.loc[test,'text'].to_numpy())
    cm = common.metrics(y[calibration],pc,ct); sm = common.metrics(y[calibration],pc,st)
    tm = common.metrics(y[test],pt,ct); ts = common.metrics(y[test],pt,st)
    def good(m,d,serving):
        return (m['precision']>=.98 and m['recall']>=.1 and m['falsePositiveRate']<=.001 and d<=.002) if serving else (
            m['precision']>=.9 and m['recall']>=.5 and m['f1']>=.65 and m['falsePositiveRate']<=.05 and d<=.05)
    dc = float((pc[deep[calibration]]>=ct).mean()); ds = float((pc[deep[calibration]]>=st).mean())
    dt = float((pt[deep[test]]>=ct).mean()); dst = float((pt[deep[test]]>=st).mean())
    failures = []
    if not good(cm,dc,False) or not good(tm,dt,False): failures.append('independent_classification_metrics')
    if not good(sm,ds,True) or not good(ts,dst,True): failures.append('low_false_alarm_warning_metrics')
    report = {'calibration':cm,'test':tm,'servingCalibration':sm,'servingTest':ts,
              'deepPathBenign':{'testSamples':int((deep&test).sum()),'classificationFalsePositiveRate':dt,'servingFalsePositiveRate':dst},
              'release':{'passed':not failures,'failures':failures},'testEvaluations':1,'registeredDomainOverlap':0,
              'previousTestReusedAsCalibration':True,'temporalForwardValidation':False,'campusDomainValidationAvailable':False,
              'previousRejectedExperiment':{'version':'V2','report':prior['report']}}
    model = {**prior['model'],'threshold':st}; proof = []
    test_frame = frame.loc[test]
    for j in np.linspace(0,int(test.sum())-1,120,dtype=int):
        row = test_frame.iloc[j]
        proof.append({'sourceShard':row.shard,'sourceRow':int(row.sourceRow),'sourceSampleId':row.sha256,
                      'sourceSplit':'train','evaluationPartition':'UNTOUCHED_DOMAIN_TEST','label':int(y[test][j]),
                      'labelSource':'ORIGINAL_PHRESHPHISH_ANNOTATION','score':float(pt[j])})
    bundle = {key:prior[key] for key in ['landingUrl','license','citation','sourceRevision','sourceProjectionManifestSha256']}
    bundle.update({'schemaVersion':3,'sourceType':'PHRESHPHISH_URL_RISK_V3','scope':'EXTERNAL_LINK_WARNING_ONLY',
                   'trainedAt':prior['trainedAt'],'calibratedAt':common.utcnow(),'labelSource':'ORIGINAL_PHRESHPHISH_ANNOTATION',
                   'dataset':{'rawRows':source['rows'],'cleanUniqueUrls':len(frame),'splits':counts,'sourceVerificationRows':len(proof)},
                   'protocol':protocol,'report':report,'model':model})
    common.atomic_json(R/'model-bundle-v3.json',bundle,compact=True)
    common.atomic_json(R/'source-verification-v3.json',{'sourceRevision':source['protocol']['revision'],'checks':120,'humanCampusReviews':0,'rows':proof})
    common.atomic_json(marker,{'completedAt':common.utcnow(),'report':report})
    print(json.dumps({'report':report,'sourceVerificationRows':len(proof)}),flush=True)

if __name__=='__main__': main()
