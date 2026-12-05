import test from 'node:test';
import assert from 'node:assert/strict';
import {feedbackResearchStatus} from '../src/feedback-research.mjs';

test('real external training reports failure without enabling a campus model',()=>{
 const s=feedbackResearchStatus();
 assert.equal(s.trained,true);assert.equal(s.enabled,false);assert.equal(s.testSamples,16074);
 assert.equal(s.campusIndependentLabelsAdded,0);assert.equal(s.deploymentGate.passed,false);
 assert.ok(s.metrics.test.student.falsePositiveRate>.2);
 assert.equal(s.sourceUrl,'https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce');
 assert.equal(s.student,undefined);
});
test('report readers cannot change model state or the frozen report',()=>{
 const s=feedbackResearchStatus();s.enabled=true;s.metrics.test.student.precision=1;
 const reread=feedbackResearchStatus();assert.equal(reread.enabled,false);assert.ok(reread.metrics.test.student.precision<.6);
});
