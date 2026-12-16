'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseLogs, buildDigest, normalizeMessage, extractFields, repoRelativePath } = require('../lib/logParser');
const { extractJson, stripCodeFences } = require('../lib/nexus');
const { renderMarkdown } = require('../lib/report');

const SAMPLE = `2026-12-15T09:00:00.102Z INFO [boot] starting
2026-12-15T09:15:03.442Z INFO [checkout] POST /api/checkout order=ORD-10482 country=KH items=2
2026-12-15T09:15:03.447Z ERROR [checkout] order=ORD-10482 failed status=500
TypeError: Cannot read properties of undefined (reading 'baseFee')
    at getShippingQuote (/app/src/shipping.js:33:26)
    at checkout (/app/src/cart.js:26:29)
2026-12-15T09:15:09.108Z INFO [checkout] POST /api/checkout order=ORD-10483 country=KH items=2
2026-12-15T09:15:09.112Z ERROR [checkout] order=ORD-10483 failed status=500
TypeError: Cannot read properties of undefined (reading 'baseFee')
    at getShippingQuote (/app/src/shipping.js:33:26)
    at checkout (/app/src/cart.js:26:29)
2026-12-15T09:13:01.887Z INFO [checkout] POST /api/checkout order=ORD-10477 country=ZZ items=1
2026-12-15T09:13:01.888Z ERROR [checkout] order=ORD-10477 rejected status=400 reason=UNSUPPORTED_COUNTRY: ZZ
2026-12-15T09:11:16.004Z INFO [http] GET /favicon.ico status=404
`;

test('normalises ids and numbers in messages', () => {
  assert.equal(normalizeMessage('order=ORD-10482 failed status=500 at 0.25'), 'order=<id> failed status=<n> at <num>');
});

test('extracts key=value fields', () => {
  assert.deepEqual(extractFields('POST /api/checkout order=ORD-10482 country=KH items=2'), {
    country: 'KH',
    items: '2',
  });
});

test('maps stack paths to repo relative paths and ignores node internals', () => {
  assert.equal(repoRelativePath('/app/src/shipping.js'), 'src/shipping.js');
  assert.equal(repoRelativePath('/srv/app/src/cart.js'), 'src/cart.js');
  assert.equal(repoRelativePath('node:events'), null);
  assert.equal(repoRelativePath('/app/node_modules/express/index.js'), null);
});

test('clusters identical error signatures and extracts the top app frame', () => {
  const parsed = parseLogs(SAMPLE);
  assert.equal(parsed.lineCount, 14);
  assert.equal(parsed.clusters.length, 2);
  const primary = parsed.primaryCluster;
  assert.equal(primary.count, 2);
  assert.equal(primary.errorType, 'TypeError');
  assert.equal(primary.topFrame.repoPath, 'src/shipping.js');
  assert.equal(primary.topFrame.line, 33);
  assert.equal(primary.topFrame.fn, 'getShippingQuote');
  assert.equal(primary.fields.country.KH, 2);
  assert.equal(primary.fields.status['500'], 2);
});

test('builds a compact digest for model prompts', () => {
  const digest = buildDigest(parseLogs(SAMPLE));
  assert.equal(digest.errorSignatures, 2);
  assert.equal(digest.clusters[0].topFrame, 'src/shipping.js:33 in getShippingQuote()');
  assert.ok(digest.clusters[0].sample.length > 0);
  assert.ok(digest.clusters.every((c) => !Array.isArray(c.sampleEvents)));
});

test('parses fenced and embedded JSON replies', () => {
  assert.deepEqual(extractJson('```json\n{"ok":true}\n```'), { ok: true });
  assert.deepEqual(extractJson('Here you go: {"a": 1} done'), { a: 1 });
  assert.throws(() => extractJson('not json at all'), /Could not parse JSON/);
});

test('strips code fences from generated files', () => {
  assert.equal(stripCodeFences('```js\nconst x = 1;\n```'), 'const x = 1;\n');
  assert.equal(stripCodeFences('const x = 1;'), 'const x = 1;\n');
});

test('renders a markdown report with evidence, diff and ledger', () => {
  const md = renderMarkdown({
    generatedAt: '2026-12-16T00:00:00.000Z',
    durationMs: 12000,
    repo: { name: 'shoplite' },
    incident: {
      title: 'Checkout 500s',
      severity: 'high',
      summary: 'KH orders crash',
      affectedFlow: 'POST /api/checkout',
      impact: 'Customers cannot pay',
      signals: ['5 crashes for country=KH'],
    },
    parse: {
      lineCount: 10,
      errorEventCount: 2,
      clusters: [
        { id: 'C1', count: 2, title: 'TypeError: boom', topFrame: { file: 'src/shipping.js', line: 33, fn: 'getShippingQuote' }, fields: { country: { KH: 2 } } },
      ],
    },
    rootCause: {
      rootCause: 'KH maps to sea.',
      confidence: 0.95,
      whyItCrashes: 'rate is undefined',
      fixStrategy: 'Map KH to APAC',
      evidence: [{ file: 'src/shipping.js', line: 23, quote: "KH: 'sea',", explanation: 'bad zone', verified: true }],
    },
    reproduction: {
      testFile: 'test/incident-regression.test.js',
      content: "test('kh', () => {});",
      explanation: 'checks KH quote',
      attempts: 1,
      baseline: { passed: true, exitCode: 0, passCount: 10, failCount: 0, durationMs: 100 },
      beforeFix: { passed: false, exitCode: 1, passCount: 0, failCount: 1, durationMs: 100, output: 'failed' },
    },
    patch: {
      summary: 'Map KH to APAC',
      attempts: 1,
      changes: [{ file: 'src/shipping.js', explanation: 'fix zone' }],
      filesChanged: ['src/shipping.js'],
      fullDiff: "--- a/src/shipping.js\n+++ b/src/shipping.js\n-KH: 'sea',\n+KH: 'APAC',",
      verification: {
        regression: { passed: true, exitCode: 0, passCount: 1, failCount: 0, durationMs: 100, output: 'ok' },
        fullSuite: { passed: true, exitCode: 0, passCount: 11, failCount: 0, durationMs: 150, output: 'ok' },
      },
    },
    nexus: {
      calls: [
        { purpose: 'incident triage', requestedModel: 'auto', routedModel: 'fast-model', latencyMs: 2000, totalTokens: 3000, costUsd: 0.001 },
      ],
      totals: { calls: 1, promptTokens: 2000, completionTokens: 1000, totalTokens: 3000, costUsd: 0.001, latencyMs: 2000 },
    },
  });
  assert.match(md, /# IncidentLens Report — Checkout 500s/);
  assert.match(md, /VERIFIED `src\/shipping.js:23`/);
  assert.match(md, /fast-model/);
  assert.match(md, /\+KH: 'APAC',/);
  assert.match(md, /\| Full suite after patch \| pass \| 11 \| 0 \|/);
});
