import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSnapshot, getSampleSnapshot, makeCustomProfile, parseSnapshot, profiles } from '../lib/evaluator';

void test('empty snapshot receives no free outcome points', () => {
  const report = evaluateSnapshot(profiles.commerce, { tools: [] });
  assert.equal(report.score, 0);
  assert.equal(report.label, 'Incomplete');
});
void test('unknown annotation is neither read nor write nor proven', () => {
  const report = evaluateSnapshot(makeCustomProfile('read', 'read_state', 'Person confirms changes'), { tools: [{ name: 'read_state', description: 'Read', evidence: { readBackVerified: true } }] });
  assert.equal(report.readTools, 0); assert.equal(report.writeTools, 0); assert.equal(report.unknownTools, 1);
  assert.equal(report.journey[0].state, 'warn');
});
void test('missing runtime observations receive no credit', () => {
  const report = evaluateSnapshot(profiles.editor, { ...getSampleSnapshot('editor'), runtime: { webmcpAvailable: true } });
  assert.equal(report.dimensions.find(d => d.name === 'Runtime evidence')?.score, 33);
  assert.equal(report.label, 'Needs proof');
});
void test('read name without an assertion is not proof', () => {
  const sample = getSampleSnapshot('editor'); delete sample.tools[0].evidence;
  assert.equal(evaluateSnapshot(profiles.editor, sample).journey[0].state, 'warn');
});
void test('Strong and passing outcomes require all 500 read-backs', () => {
  const sample = getSampleSnapshot('editor');
  while (sample.tools.length < 500) sample.tools.push({ ...sample.tools[0], name: `read_${sample.tools.length}` });
  const full = evaluateSnapshot(profiles.editor, sample);
  assert.equal(full.outcomesEvidenced, 500);
  assert.equal(full.label, 'Strong');
  assert.equal(full.score, 100);
  assert.equal(full.findings.find(f => f.title === 'Outcome evidence')?.state, 'pass');

  delete sample.tools[0].evidence;
  const partial = evaluateSnapshot(profiles.editor, sample);
  assert.equal(partial.outcomesEvidenced, 499);
  assert.equal(partial.label, 'Needs proof');
  assert.equal(partial.findings.find(f => f.title === 'Outcome evidence')?.state, 'warn');
  assert.equal(partial.dimensions.find(d => d.name === 'Reported outcomes')?.score, 99);
  assert.equal(partial.score, 99);
});
void test('broken approval boundary blocks even with otherwise full evidence', () => {
  const sample = getSampleSnapshot('editor'); sample.tools[0].evidence = { readBackVerified: true, humanConfirmationPreserved: false };
  const report = evaluateSnapshot(profiles.editor, sample);
  assert.equal(report.label, 'Blocked');
  assert.equal(report.score, 85);
  assert.equal(report.dimensions.find(d => d.name === 'Approval evidence')?.score, 0);
  assert.match(report.summary, /regardless of its numeric evidence score/);
  assert.ok(report.findings.some(f => f.title === 'Approval boundary reported broken' && f.state === 'fail'));
});
void test('missing approval is explicitly unverified', () => {
  const sample = getSampleSnapshot('editor'); for (const tool of sample.tools) delete tool.evidence?.humanConfirmationPreserved;
  assert.equal(evaluateSnapshot(profiles.editor, sample).label, 'Needs proof');
});
void test('custom contract keeps supplied names and empty draft stays empty', () => {
  assert.deepEqual(makeCustomProfile('My task', 'read_x, read_x, write_x', 'Review').capabilities.map(c => c.candidates[0]), ['read_x', 'write_x']);
  assert.equal(makeCustomProfile('', '', '').capabilities.length, 0);
});
void test('distinct non-Latin tool names do not satisfy the same capability', () => {
  const profile = makeCustomProfile('Read stock', 'read_在庫', 'Review changes');
  const snapshot = parseSnapshot(JSON.stringify({ tools: [{ name: 'read_商品', description: 'Read product' }] }));
  assert.equal(evaluateSnapshot(profile, snapshot).journey[0].state, 'fail');
});
function evaluateNames(expected: string, ...names: string[]) {
  const profile = makeCustomProfile('Read inventory', expected, 'Review changes');
  const snapshot = parseSnapshot(JSON.stringify({
    runtime: { webmcpAvailable: true, topLevelPage: true, lifecycleCleanup: true },
    tools: names.map(name => ({
      name, description: 'Read inventory', inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true }, evidence: { readBackVerified: true, humanConfirmationPreserved: true },
    })),
  }));
  return evaluateSnapshot(profile, snapshot);
}

void test('a verified read of a different symbol cannot earn Strong', () => {
  const report = evaluateNames('read_🍎', 'read_🍏');
  assert.equal(report.journey[0].tool, null);
  assert.equal(report.journey[0].state, 'fail');
  assert.equal(report.label, 'Incomplete');
  assert.equal(report.score, 70);
  assert.equal(report.outcomesEvidenced, 1);
});
void test('symbol names need separate tools and can coexist in one snapshot', () => {
  const expected = 'read_🍎, read_🍏';
  const partial = evaluateNames(expected, 'read_🍏');
  assert.deepEqual(partial.journey.map(row => row.tool), [null, 'read_🍏']);
  assert.equal(partial.label, 'Incomplete');
  const full = evaluateNames(expected, 'read_🍏', 'read_🍎');
  assert.deepEqual(full.journey.map(row => row.tool), ['read_🍎', 'read_🍏']);
  assert.equal(full.label, 'Strong');
});
void test('mixed letters, digits and symbols remain significant, including emoji joiners', () => {
  for (const other of ['在庫2_€', '在庫3_¥', '商品2_¥', '在庫2']) {
    assert.equal(evaluateNames('在庫2_¥', other).journey[0].state, 'fail');
  }
  assert.equal(evaluateNames('read_👩‍💻', 'read_👩💻').journey[0].state, 'fail');
});
void test('case, NFC and separators still match without counting a tool twice', () => {
  assert.equal(evaluateNames('Café 42', 'CAFE\u0301-42').label, 'Strong');
  const report = evaluateNames('read stock, read-stock', 'read_stock');
  assert.equal(report.journey.filter(row => row.state === 'pass').length, 1);
  assert.equal(report.label, 'Incomplete');
  assert.throws(() => evaluateNames('café', 'Café', 'Cafe\u0301'), /Duplicate or ambiguous/);
});
void test('built-in aliases still match across spaces and hyphens', () => {
  const sample = getSampleSnapshot('operations');
  sample.tools[0].name = 'List Tasks';
  sample.tools[1].name = 'get-task';
  assert.equal(evaluateSnapshot(profiles.operations, sample).label, 'Strong');
});
void test('sample objects are isolated across callers', () => {
  const sample = getSampleSnapshot('editor'); sample.tools.length = 0;
  assert.equal(getSampleSnapshot('editor').tools.length, 4);
});
for (const [label, value] of Object.entries({
  'false string': { tools: [{ name: 'a', description: '', evidence: { readBackVerified: 'false' } }] },
  'runtime number': { tools: [], runtime: { webmcpAvailable: 1 } },
  'contract number': { tools: [], contract: { intent: 3 } },
  'expected name object': { tools: [], contract: { expectedTools: [{}] } },
  'ambiguous names': { tools: [{ name: 'get-state', description: '' }, { name: 'get_state', description: '' }] },
  'future version': { schemaVersion: 2, tools: [] },
  'array root': [],
  'array schema': { tools: [{ name: 'a', description: '', inputSchema: [] }] },
})) void test(`rejects malformed snapshot: ${label}`, () => assert.throws(() => parseSnapshot(JSON.stringify(value))));
void test('accepts unknown runtime fields and nullable observations without inventing evidence', () => {
  const snapshot = parseSnapshot(JSON.stringify({ tools: [], runtime: { lifecycleCleanup: null, futureField: 'value' } }));
  assert.equal(evaluateSnapshot(profiles.commerce, snapshot).score, 0);
});
void test('rejects oversized snapshots', () => assert.throws(() => parseSnapshot(' '.repeat(1_000_001)), /limit/));
void test('the snapshot limit counts UTF-8 bytes', () => {
  const raw = JSON.stringify({ tools: [], target: 'é' });
  const exact = raw + ' '.repeat(1_000_000 - Buffer.byteLength(raw));
  assert.doesNotThrow(() => parseSnapshot(exact));
  assert.throws(() => parseSnapshot(exact + ' '), /limit/);
});
