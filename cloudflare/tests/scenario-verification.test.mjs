import test from 'node:test';
import assert from 'node:assert/strict';
import {scenarioVerificationStatus} from '../src/feedback-research.mjs';
test('scenario checks have measured counts and cannot masquerade as independent training labels',()=>{
 const s=scenarioVerificationStatus();assert.equal(s.scope,'CONTROLLED_SYSTEM_ACCEPTANCE');assert.equal(s.accounts,3);
 for(const group of [s.live,s.creditReplay]){assert.equal(group.passed,group.checks.filter(r=>r.passed).length);assert.equal(group.failed,group.checks.filter(r=>!r.passed).length);}
 assert.equal(s.completed,true);assert.equal(s.campusIndependentLabelsAdded,0);assert.equal(s.productionActivationAttempted,false);assert.equal(s.liveTimestampsChanged,false);
 assert.ok(s.live.passed>=40);assert.ok(s.creditReplay.passed>=6);assert.ok(s.trainingRegression.passed>=12);
 const text=JSON.stringify(s);assert.doesNotMatch(text,/accessToken|refreshToken|password|@qa|buyerId|sellerId|tradeId/);
});
test('reading and changing a scenario result does not change the frozen evidence',()=>{const s=scenarioVerificationStatus();s.live.passed=999;s.completed=false;assert.notEqual(scenarioVerificationStatus().live.passed,999);assert.equal(scenarioVerificationStatus().completed,true);});
