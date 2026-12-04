import bundle from '../../services/risk-model/url-risk-model.json' with {type:'json'};
import proof from '../../services/risk-model/url-risk-source-verification.json' with {type:'json'};
import {urlsInText} from './url-risk-features.mjs';
import {predictUrlModel} from './url-risk-hashing.mjs';

const finite=x=>typeof x==='number'&&Number.isFinite(x);
function measured(m){return m&&['tp','fp','tn','fn'].every(k=>Number.isSafeInteger(m[k])&&m[k]>=0)&&Math.abs(m.precision-m.tp/Math.max(1,m.tp+m.fp))<1e-10&&Math.abs(m.recall-m.tp/Math.max(1,m.tp+m.fn))<1e-10&&Math.abs(m.falsePositiveRate-m.fp/Math.max(1,m.fp+m.tn))<1e-10;}
export function usableUrlModel(b){
 const m=b?.model,r=b?.report,s=r?.servingTest,t=r?.test;
 return b?.schemaVersion===3&&b.scope==='EXTERNAL_LINK_WARNING_ONLY'&&r?.release?.passed===true&&r.registeredDomainOverlap===0&&r.testEvaluations===1&&r.previousTestReusedAsCalibration===true&&r.temporalForwardValidation===false&&measured(s)&&measured(t)&&s.precision>=.98&&s.recall>=.1&&s.falsePositiveRate<=.001&&t.precision>=.9&&t.recall>=.5&&t.f1>=.65&&t.falsePositiveRate<=.05&&r.deepPathBenign?.testSamples>=1000&&r.deepPathBenign.classificationFalsePositiveRate<=.05&&r.deepPathBenign.servingFalsePositiveRate<=.002&&m?.type==='hashed_char_logistic'&&m.hashDimensions===8192&&m.ngramMin===3&&m.ngramMax===5&&m.normalization==='l2'&&Array.isArray(m.weights)&&m.weights.length===8192&&m.weights.every(finite)&&finite(m.intercept)&&finite(m.threshold)&&m.threshold===s.threshold&&m.threshold>0&&m.threshold<1;
}
const enabled=usableUrlModel(bundle);
export function urlRiskStatus(){return{enabled,version:bundle.sourceType,scope:bundle.scope,source:bundle.citation,sourceUrl:bundle.landingUrl,license:bundle.license,sourceRevision:bundle.sourceRevision,rawRows:bundle.dataset.rawRows,trainingRows:bundle.dataset.splits.train.samples,testRows:bundle.dataset.splits.test.samples,sourceVerificationRows:proof.checks,humanCampusReviews:0,metrics:bundle.report.servingTest,classificationMetrics:bundle.report.test,deepPathBenign:bundle.report.deepPathBenign,trainedAt:bundle.trainedAt,calibratedAt:bundle.calibratedAt,previousTestReusedAsCalibration:true,temporalForwardValidation:false,campusDomainValidationAvailable:false,creditImpact:false};}
export function urlRiskProof(){return proof;}
export function assessLinks(title,description,ownOrigin){
 let ownHost='';try{ownHost=new URL(ownOrigin).hostname.toLowerCase();}catch{}
 const urls=urlsInText(String(title||'')+'\n'+String(description||'')),links=[];let unsupported=0,internal=0;
 for(const url of urls){let host='';try{host=new URL(url).hostname.toLowerCase();}catch{}
  if(ownHost&&host===ownHost){internal++;continue;}
  const scored=enabled?predictUrlModel(bundle.model,url):null;
  if(scored)links.push(scored);else unsupported++;
 }
 // Only host and numerical output enter snapshots; URL credentials/query tokens do not.
 return{enabled,version:bundle.sourceType,checked:links.length,unsupported,internal,flagged:links.some(x=>x.flagged),links,scope:'EXTERNAL_LINK_WARNING_ONLY',creditImpact:false};
}
