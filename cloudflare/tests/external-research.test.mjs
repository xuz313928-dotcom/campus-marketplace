import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {SQLiteD1} from './sqlite-d1.mjs';
import {create, saveSetting} from '../src/db.mjs';
import {externalResearchRoutes, validateExternalBundle, predictExternalStudent, verifyExternalBundle} from '../src/external-research.mjs';

const BASE = '/admin/algorithms/external-research';
const LANDING = 'https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce';
const FETCHED = '2026-12-04T01:02:03.123456+00:00';

// Isolated contract fixture; no real orders, model artifacts, or source IDs are bundled.
function fixture() {
  const source = (name, rows, hash) => ({name, url: 'https://www.kaggle.com/api/v1/datasets/download/olistbr/brazilian-ecommerce/' + name + '?raw=true', landingUrl: LANDING, license: 'CC BY-NC-SA 4.0', sha256: hash.repeat(64), bytes: 10000, rows, fetchedAt: FETCHED});
  const score = {precision: .5, recall: .5, f1: .5, falsePositiveRate: .125, rocAuc: .7, prAuc: .4, brier: .1, logLoss: .3, threshold: .4, tp: 3, fp: 3, tn: 21, fn: 3};
  const split = (samples, positives, start, end, labelCutoff) => ({samples, positives, negatives: samples - positives, start, end, labelCutoff});
  return {
    schemaVersion: 1, sourceType: 'EXTERNAL_OLIST_DELIVERY_V1', labelSource: 'source_observed_delivery', distillationTargets: 'teacher_probability', usage: 'RESEARCH_ONLY', createdAt: FETCHED,
    provenance: {sources: [source('olist_orders_dataset.csv', 200, 'a'), source('olist_order_items_dataset.csv', 300, 'b')]},
    dataset: {rawOrders: 200, rawItems: 300, eligibleOrders: 180, usableSamples: 150, positiveLabels: 30, negativeLabels: 120,
      excluded: {notDelivered: 20, missingItems: 0, notSingleSeller: 0, invalidItemAmounts: 0, missingOrInvalidTimes: 0, trainLabelsNotAvailableBeforeValidation: 20, validationLabelsNotAvailableBeforeTest: 10},
      observedStart: '2020-01-01T00:00:00', observedEnd: '2020-04-30T00:00:00'},
    splits: {
      train: split(90, 18, '2020-01-01T00:00:00', '2020-02-28T00:00:00', '2020-03-01T00:00:00'),
      validation: split(30, 6, '2020-03-01T00:00:00', '2020-03-31T00:00:00', '2020-04-01T00:00:00'),
      test: split(30, 6, '2020-04-01T00:00:00', '2020-04-30T00:00:00', null),
    },
    models: {
      baseline: {type: 'constant', probability: .2, threshold: .4},
      teacher: {type: 'HistGradientBoostingClassifier', trainedOn: 'observed_training_labels', binaryIncluded: false},
      student: {type: 'regression_tree', featureNames: ['orderValue'], root: 0, threshold: .4, inputPrecision: 'float32', maxDepth: 1, leafCount: 2,
        nodes: [{featureIndex: 0, threshold: 1.00000003, left: 1, right: 2}, {value: .1}, {value: .8}]},
    },
    report: {evaluationPartition: 'test', metrics: {baseline: {precision: 0, recall: 0, f1: 0, falsePositiveRate: 0, rocAuc: .5, prAuc: .2, brier: .16, logLoss: .5, threshold: .4}, teacher: {...score}, student: {...score}}, fidelity: {train: {mae: .01, rmse: .02}, validation: {mae: .02, rmse: .03}, test: {mae: .03, rmse: .04}}},
    verification: {examples: [
      {features: {orderValue: 1.00000004}, studentProbability: .1, observedLabel: 0, teacherProbability: .12},
      {features: {orderValue: 2}, studentProbability: .8, observedLabel: 1, teacherProbability: .75},
    ]},
  };
}

async function context(t) {
  const db = new SQLiteD1(await fs.readFile(new URL('../schema.sql', import.meta.url), 'utf8'));
  t.after(() => db.close());
  db.db.prepare('INSERT INTO users(id,username,email,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?)')
    .run(1, 'research-contract', 'research-contract@example.invalid', 'ISOLATED_TEST_ONLY', '2020-01-01', '2020-01-01');
  return {db, user: {id: 1, username: 'research-contract', roles: ['ADMIN']}, params: new URLSearchParams(), request: new Request('https://test.invalid')};
}

const route = (ctx, suffix = '', method = 'GET', body = {}) => externalResearchRoutes({...ctx, path: BASE + suffix, method, body});
const count = (ctx, kind) => ctx.db.db.prepare('SELECT count(*) n FROM records WHERE kind=?').get(kind).n;
const invalid = change => { const bundle = fixture(); change(bundle); return bundle; };
const badRequest = error => error.status === 400;

test('external bundle retains a null final label cutoff and performs sklearn-compatible float32 traversal', () => {
  const bundle = fixture();
  assert.equal(validateExternalBundle(bundle), bundle);
  assert.equal(bundle.splits.test.labelCutoff, null);
  assert.ok(1.00000004 > bundle.models.student.nodes[0].threshold, 'a direct float64 comparison would choose the opposite leaf');
  assert.equal(Math.fround(1.00000004), 1);
  assert.equal(predictExternalStudent(bundle.models.student, {orderValue: 1.00000004}), .1);
  assert.equal(predictExternalStudent(bundle.models.student, {orderValue: 2}), .8);
  assert.deepEqual(verifyExternalBundle(bundle).map(row => row.matched), [true, true]);
  assert.throws(() => validateExternalBundle(invalid(b => b.splits.test.labelCutoff = '2020-05-01T00:00:00')), badRequest);
  for (const features of [{}, {orderValue: '1'}, {orderValue: NaN}, {orderValue: Infinity}]) {
    assert.throws(() => predictExternalStudent(bundle.models.student, features), badRequest);
  }
});

test('import, latest, export and verification use SQLite storage and preserve original UTC provenance verbatim', async t => {
  const ctx = await context(t);
  const initial = await route(ctx);
  assert.deepEqual((await initial.json()).data, {available: false, activeForCampusRisk: false});
  await assert.rejects(() => route(ctx, '/export'), error => error.status === 404);
  await assert.rejects(() => route(ctx, '/verify', 'POST'), error => error.status === 404);
  const bundle = fixture();
  const importedResponse = await route(ctx, '/import', 'POST', {bundle});
  assert.equal(importedResponse.headers.get('cache-control'), 'no-store');
  const imported = (await importedResponse.json()).data;
  assert.equal(imported.available, true);
  assert.equal(imported.activeForCampusRisk, false);
  assert.match(imported.artifactSha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(imported.bundle, bundle);
  const stored = JSON.parse(ctx.db.db.prepare("SELECT body FROM records WHERE kind='external_research'").get().body);
  assert.equal(stored.bundle.provenance.sources[0].fetchedAt, FETCHED);
  assert.equal(stored.bundle.provenance.sources[1].fetchedAt, FETCHED);
  assert.deepEqual((await (await route(ctx)).json()).data, imported);
  const exportedResponse = await route(ctx, '/export');
  const exportedText = await exportedResponse.text();
  assert.ok(exportedText.includes(FETCHED));
  assert.deepEqual(JSON.parse(exportedText).data, bundle);
  const verified = (await (await route(ctx, '/verify', 'POST')).json()).data;
  assert.equal(verified.passed, true);
  assert.equal(verified.checked, 2);
  assert.equal(verified.recordId, imported.recordId);
  assert.equal(verified.artifactSha256, imported.artifactSha256);
  assert.equal(verified.activeForCampusRisk, false);
  assert.deepEqual(verified.results.map(row => row.observedLabel), [0, 1]);
});

test('identical imports are idempotent and never alter campus risk models, snapshots or active settings', async t => {
  const ctx = await context(t);
  await saveSetting(ctx.db, 'riskActive', {modelId: 777, marker: 'existing-campus-model'});
  await create(ctx.db, 'risk', {featureSchemaVersion: 'RISK_FEATURES_V1', independentLabel: 1, reviewedBy: 9}, {ownerId: 1, state: 'REVIEWED'});
  await create(ctx.db, 'risk_model', {report: {source: 'existing-campus-labels'}}, {ownerId: 1, state: 'VALIDATED'});
  const beforeRecords = ctx.db.db.prepare("SELECT * FROM records WHERE kind IN ('risk','risk_model') ORDER BY id").all();
  const beforeSetting = ctx.db.db.prepare("SELECT * FROM settings WHERE key='riskActive'").get();
  const first = (await (await route(ctx, '/import', 'POST', {bundle: fixture()})).json()).data;
  const second = (await (await route(ctx, '/import', 'POST', {bundle: fixture()})).json()).data;
  assert.deepEqual(second, first);
  assert.equal(count(ctx, 'external_research'), 1);
  assert.equal(count(ctx, 'audit'), 1);
  await route(ctx, '/verify', 'POST');
  await route(ctx, '/export');
  assert.deepEqual(ctx.db.db.prepare("SELECT * FROM records WHERE kind IN ('risk','risk_model') ORDER BY id").all(), beforeRecords);
  assert.deepEqual(ctx.db.db.prepare("SELECT * FROM settings WHERE key='riskActive'").get(), beforeSetting);
});

test('all research operations reject ordinary users before any data or audit writes', async t => {
  const ctx = await context(t);
  const user = {...ctx, user: {...ctx.user, roles: ['USER']}};
  for (const [suffix, method] of [['', 'GET'], ['/import', 'POST'], ['/export', 'GET'], ['/verify', 'POST']]) {
    await assert.rejects(() => route(user, suffix, method, {bundle: fixture()}), error => error.status === 403);
  }
  await assert.rejects(() => route({...ctx, user: null}, '/import', 'POST', {bundle: fixture()}), error => error.status === 401);
  assert.equal(count(ctx, 'external_research'), 0);
  assert.equal(count(ctx, 'audit'), 0);
  assert.equal(await externalResearchRoutes({...user, path: '/unrelated', method: 'GET'}), undefined);
});

test('reimporting an older artifact reuses its historical digest without replacing the latest record', async t => {
  const ctx = await context(t);
  const first = (await (await route(ctx, '/import', 'POST', {bundle: fixture()})).json()).data;
  const nextBundle = fixture();
  nextBundle.createdAt = '2026-12-04T01:03:03.123456+00:00';
  const second = (await (await route(ctx, '/import', 'POST', {bundle: nextBundle})).json()).data;
  assert.notEqual(second.artifactSha256, first.artifactSha256);
  assert.notEqual(second.recordId, first.recordId);
  const reused = (await (await route(ctx, '/import', 'POST', {bundle: fixture()})).json()).data;
  assert.deepEqual(reused, first);
  assert.equal(count(ctx, 'external_research'), 2);
  assert.equal(count(ctx, 'audit'), 2);
  assert.equal((await (await route(ctx)).json()).data.recordId, second.recordId);
});

test('inconsistent observed labels, sample totals and temporal availability are rejected', () => {
  const cases = [
    b => b.dataset.rawOrders++,
    b => b.dataset.usableSamples--,
    b => b.dataset.eligibleOrders = 100,
    b => b.dataset.positiveLabels++,
    b => { b.dataset.positiveLabels = 31; b.dataset.negativeLabels = 119; },
    b => b.splits.train.negatives--,
    b => { b.splits.validation.positives++; b.splits.validation.negatives--; },
    b => b.splits.validation.start = b.splits.train.end,
    b => b.splits.train.labelCutoff = '2020-03-02T00:00:00',
    b => b.splits.validation.labelCutoff = '2020-04-02T00:00:00',
    b => b.splits.test.positives = 0,
  ];
  for (const [index, change] of cases.entries()) assert.throws(() => validateExternalBundle(invalid(change)), badRequest, 'invalid statistical/temporal case ' + index);
});

test('fake source hosts, owners, nested paths, licenses and teacher-as-truth declarations are rejected', () => {
  const cases = [
    b => b.provenance.sources[0].url = b.provenance.sources[0].url.replace('www.kaggle.com', 'kaggle.example.invalid'),
    b => b.provenance.sources[0].url = b.provenance.sources[0].url.replace('/olistbr/', '/mirror/'),
    b => b.provenance.sources[0].url = b.provenance.sources[0].url.replace('/brazilian-ecommerce/', '/brazilian-ecommerce/nested/'),
    b => b.provenance.sources[0].name = 'mirror-orders.csv',
    b => b.provenance.sources[0].landingUrl = 'https://mirror.example.invalid/olist',
    b => b.provenance.sources[0].license = 'CC0',
    b => b.provenance.sources[0].sha256 = 'unverified',
    b => b.provenance.sources[1] = {...b.provenance.sources[0]},
    b => b.labelSource = 'teacher_probability',
    b => b.distillationTargets = 'independent_review',
    b => b.usage = 'PRODUCTION',
  ];
  for (const [index, change] of cases.entries()) assert.throws(() => validateExternalBundle(invalid(change)), badRequest, 'invalid provenance case ' + index);
});

test('cyclic, unreachable or invalid probability trees and mismatching verification examples are rejected', () => {
  const cases = [
    b => b.models.student.nodes[0].left = 0,
    b => b.models.student.nodes[0].right = 1,
    b => b.models.student.nodes.push({value: .2}),
    b => b.models.student.nodes[1].value = 1.1,
    b => b.models.student.nodes[0].featureIndex = 2,
    b => b.models.student.nodes[0].threshold = Infinity,
    b => b.verification.examples[0].studentProbability = .8,
    b => b.verification.examples[0].observedLabel = 3,
    b => b.models.student.inputPrecision = 'float64',
    b => b.report.metrics.teacher.brier = NaN,
  ];
  for (const [index, change] of cases.entries()) assert.throws(() => validateExternalBundle(invalid(change)), badRequest, 'invalid model/metric case ' + index);
});

test('rejected imports do not replace a valid stored research result or add audit entries', async t => {
  const ctx = await context(t);
  const imported = (await (await route(ctx, '/import', 'POST', {bundle: fixture()})).json()).data;
  const bad = invalid(b => b.models.student.nodes[0].left = 0);
  await assert.rejects(() => route(ctx, '/import', 'POST', {bundle: bad}), badRequest);
  assert.equal(count(ctx, 'external_research'), 1);
  assert.equal(count(ctx, 'audit'), 1);
  assert.deepEqual((await (await route(ctx)).json()).data, imported);
});

test('verification revalidates the persisted artifact rather than trusting a previously imported claim', async t => {
  const ctx = await context(t);
  await route(ctx, '/import', 'POST', {bundle: fixture()});
  ctx.db.db.prepare("UPDATE records SET body=json_set(body,'$.bundle.verification.examples[0].studentProbability',0.9) WHERE kind='external_research'").run();
  await assert.rejects(() => route(ctx, '/verify', 'POST'), badRequest);
});
