import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('entry document revalidates privately and references complete client assets', async ({ request }) => {
  let html = '';
  for (let round = 0; round < 2; round++) {
    for (const path of ['/', '/?_rsc=release-cache-check']) {
      for (const method of ['GET', 'HEAD']) {
        const response = await request.fetch(path, {
          method,
          headers: path.includes('_rsc') ? { RSC: '1' } : {},
        });
        expect(response.status()).toBe(200);
        const policy = response.headers()['cache-control'];
        for (const directive of ['private', 'no-cache', 'max-age=0', 'must-revalidate']) expect(policy).toContain(directive);
        expect(policy).not.toMatch(/s-maxage|stale-while-revalidate|no-store/);
        if (method === 'HEAD') expect((await response.body()).length).toBe(0);
        else if (path === '/') html = await response.text();
      }
    }
  }
  const assets = [...new Set([...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(match => match[1]).filter(path => path.startsWith('/_next/static/') && /\.(js|css)$/.test(path)))];
  expect(assets.some(path => path.endsWith('.js'))).toBe(true);
  expect(assets.some(path => path.endsWith('.css'))).toBe(true);
  for (const path of assets) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toMatch(path.endsWith('.css') ? /text\/css/ : /(?:java|ecma)script/);
    expect(await response.body()).toEqual(await readFile('dist/client' + path));
  }
  expect((await request.get('/_next/static/chunks/missing-prism-release-check.js')).status()).toBe(404);
});
const snapshot = {
  schemaVersion: 1, target: 'https://workspace.example/task', profile: 'operations',
  contract: { intent: 'Read a shipment', expectedTools: ['get_shipment'], approvalRule: 'A person approves dispatch' },
  runtime: { webmcpAvailable: true, topLevelPage: true, lifecycleCleanup: null },
  tools: [{ name: 'get_shipment', description: 'Read shipment', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true }, evidence: { readBackVerified: true } }],
};
async function mockWebMCP(page, fail = false) {
  await page.addInitScript(({ fail }) => {
    window.prismTools = new Map(); window.registrationCount = 0;
    Object.defineProperty(document, 'modelContext', { configurable: true, value: { registerTool: async (tool, options) => {
      if (fail) throw new Error('Registration unavailable');
      window.registrationCount++; window.prismTools.set(tool.name, tool);
      options.signal.addEventListener('abort', () => { if (window.prismTools.get(tool.name) === tool) window.prismTools.delete(tool.name); });
    } } });
  }, { fail });
}
const call = (page, name, input = {}) => page.evaluate(async ({ name, input }) => window.prismTools.get(name).execute(input), { name, input });
async function importFile(page) {
  await expect(page.getByText('Checking browser support…', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Runner snapshot', exact: true }).click();
  await page.getByLabel('Import snapshot file').setInputFiles({ name: 'snapshot.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(snapshot)) });
}
test('import preserves custom contract and changing profile keeps JSON and marks report stale', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await mockWebMCP(page); await page.goto('/'); await importFile(page);
  await expect(page.locator('#custom-intent')).toHaveValue('Read a shipment');
  await expect(page.getByTestId('report-context')).toContainText('https://workspace.example/task');
  const original = await page.getByLabel('Runner snapshot JSON').inputValue();
  await page.locator('#profile').selectOption('editor');
  await expect(page.getByLabel('Runner snapshot JSON')).toHaveValue(original);
  await expect(page.getByText('Setup changed. Run evaluation to refresh this report.')).toBeVisible();
  expect((await call(page, 'get_latest_evaluation')).stale).toBe(true);
  await page.getByRole('button', { name: 'Evaluate runner snapshot', exact: true }).click();
  await expect(page.getByTestId('report-context')).toContainText('Find content, propose edits');
  expect((await call(page, 'get_latest_evaluation')).source).toBe('snapshot');
  expect(errors).toEqual([]);
});
test('a comma in an imported tool name stays part of one capability', async ({ page }) => {
  await mockWebMCP(page); await page.goto('/');
  await expect(page.getByText('Checking browser support…', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Runner snapshot', exact: true }).click();
  const name = 'read,label';
  const raw = JSON.stringify({
    ...snapshot, contract: { ...snapshot.contract, expectedTools: [name] },
    tools: [{ ...snapshot.tools[0], name }],
  });
  await page.getByLabel('Import snapshot file').setInputFiles({
    name: 'comma.json', mimeType: 'application/json', buffer: Buffer.from(raw),
  });
  await expect(page.locator('#custom-tools')).toHaveValue(JSON.stringify([name]));
  expect((await call(page, 'get_evaluation_context')).expectedCapabilities).toEqual([name]);
  const report = await call(page, 'get_latest_evaluation');
  expect(report.journey).toMatchObject([{ job: name, tool: name, state: 'pass' }]);
  expect(report.synthetic).toBe(false);
  await page.locator('#profile').selectOption('editor');
  await page.locator('#profile').selectOption('custom');
  expect((await call(page, 'evaluate_current_snapshot')).journey).toEqual(report.journey);
  await expect(page.getByLabel('Runner snapshot JSON')).toHaveValue(raw);
});
test('an explicitly empty expected list does not turn observed tools into requirements', async ({ page }) => {
  await mockWebMCP(page); await page.goto('/');
  await expect(page.getByText('Checking browser support…', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Runner snapshot', exact: true }).click();
  const raw = JSON.stringify({ ...snapshot, contract: { ...snapshot.contract, expectedTools: [] } });
  await page.getByLabel('Import snapshot file').setInputFiles({ name: 'empty.json', mimeType: 'application/json', buffer: Buffer.from(raw) });
  await expect(page.getByLabel('Runner snapshot JSON')).toHaveValue(raw);
  await expect(page.locator('#custom-tools')).toHaveValue('');
  expect((await call(page, 'get_latest_evaluation')).journey).toEqual([]);
  await expect(page.locator('#evidence-gaps')).toContainText('No expected tools');
});
test('agent reads real custom fields and evaluates actual snapshot without re-registering', async ({ page }) => {
  await mockWebMCP(page); await page.goto('/'); await importFile(page);
  const registrations = await page.evaluate(() => window.registrationCount);
  expect((await call(page, 'get_evaluation_context')).expectedCapabilities).toEqual(['get_shipment']);
  await page.locator('#custom-tools').fill('get_shipment, dispatch');
  const result = await call(page, 'evaluate_current_snapshot');
  expect(result.journey.find(row => row.job === 'dispatch').state).toBe('fail');
  expect(result.source).toBe('snapshot'); expect(result.stale).toBe(false);
  expect((await call(page, 'get_latest_evaluation')).score).toBe(result.score);
  expect(await page.evaluate(() => window.registrationCount)).toBe(registrations);
  await expect(page.getByText('1 expected capabilities missing')).toBeVisible();
  await expect(call(page, 'choose_evaluation_profile', { profile: 'editor', extra: true })).rejects.toThrow('Only profile');
  const sample = await call(page, 'run_sample_evaluation', { profile: 'custom' });
  expect(sample.source).toBe('sample'); expect(sample.contract.intent).toBe('Read a shipment');
  await expect(page.getByText('Example evaluation · synthetic evidence')).toBeVisible();
});
test('invalid JSON types never overwrite a previous report; export records stale provenance', async ({ page }) => {
  await page.goto('/'); await importFile(page);
  await page.getByLabel('Runner snapshot JSON').fill('{"tools":[],"contract":{"intent":2}}');
  await page.getByRole('button', { name: 'Evaluate runner snapshot', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('must be a string');
  const downloadPromise = page.waitForEvent('download'); await page.getByRole('button', { name: 'Download report JSON' }).click();
  const download = await downloadPromise; const report = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(report.stale).toBe(true); expect(report.target).toBe(snapshot.target); expect(report.contract.intent).toBe(snapshot.contract.intent);
  await page.getByRole('button', { name: 'New evaluation' }).click();
  await expect(page.getByText('Example evaluation · synthetic evidence')).toBeVisible();
  await expect(page.getByText('Setup changed. Run evaluation to refresh this report.')).toHaveCount(0);
});
test('fragment import preserves contract and removes the fragment even when malformed', async ({ page }) => {
  await page.goto('/#prism-snapshot=' + Buffer.from(JSON.stringify(snapshot)).toString('base64url'));
  await expect(page.locator('#custom-tools')).toHaveValue('get_shipment'); expect(new URL(page.url()).hash).toBe('#report');
  await page.goto('/#prism-snapshot=invalid'); await page.reload();
  await expect(page.getByRole('alert')).toContainText('Companion import failed'); expect(new URL(page.url()).hash).toBe('#report');
});
test('registration failure keeps manual evaluation working', async ({ page }) => {
  await mockWebMCP(page, true); await page.goto('/');
  await expect(page.getByText('WebMCP registration failed.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Run purpose-aware example' }).click();
  await expect(page.getByText('Example evaluation · synthetic evidence')).toBeVisible();
});
test('desktop and mobile have no horizontal overflow and retain usable report controls', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 }); await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const geometry = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth, overflow: [...document.querySelectorAll('main *')].filter(node => node.getBoundingClientRect().right > innerWidth).slice(0,8).map(node => ({ tag: node.tagName, id: node.id, text: node.textContent.slice(0,60), right: node.getBoundingClientRect().right })) }));
  expect(geometry.width, JSON.stringify(geometry)).toBeLessThanOrEqual(geometry.viewport);
  await expect(page.getByText('Checking browser support…', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/prism-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await importFile(page); await expect(page.getByRole('button', { name: 'Download report JSON' })).toBeVisible();
  const mobile = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth, overflow: [...document.querySelectorAll('main *')].filter(node => node.getBoundingClientRect().right > innerWidth).slice(0,8).map(node => ({ tag: node.tagName, id: node.id, text: node.textContent.slice(0,60), right: node.getBoundingClientRect().right })) }));
  expect(mobile.width, JSON.stringify(mobile)).toBeLessThanOrEqual(mobile.viewport);
  await page.evaluate(() => window.scrollTo(0,0));
  await page.screenshot({ path: 'test-results/prism-mobile.png', fullPage: true });
});

test('first run imports one synthetic tool and protects edits', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Checking browser support…', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Runner snapshot', exact: true }).click();
  const sample = page.getByRole('button', { name: /tiny synthetic snapshot/ });
  const draft = page.getByLabel('Runner snapshot JSON');
  const pending = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download synthetic snapshot' }).press('Enter');
  const file = await pending;
  expect(file.suggestedFilename()).toBe('prism-synthetic-snapshot.json');
  const bytes = await readFile(await file.path());
  await expect(draft).toHaveValue('');
  await sample.press('Enter');
  await expect(page.getByTestId('report-context')).toContainText('https://synthetic.example');
  expect(JSON.parse(await draft.inputValue()).tools).toHaveLength(1);
  await expect(page.locator('.score-card').getByText('1 of 1 outcome evidenced', { exact: true })).toBeVisible();
  await draft.fill('unfinished');
  await sample.click();
  const dialog = page.getByRole('dialog', { name: 'Replace current work?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await expect(dialog).toContainText('contract, snapshot and report');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(sample).toBeFocused();
  await expect(draft).toHaveValue('unfinished');
  await sample.press('Enter');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(sample).toBeFocused();
  await expect(draft).toHaveValue('unfinished');
  await expect(page.getByTestId('report-context')).toContainText('https://synthetic.example');
  await sample.press('Enter');
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Replace with fictional sample' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  expect(JSON.parse(await draft.inputValue()).tools).toHaveLength(1);
  await draft.fill('unfinished');
  const second = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download synthetic snapshot' }).click();
  expect(await readFile(await (await second).path())).toEqual(bytes);
  await expect(draft).toHaveValue('unfinished');
  await page.getByLabel('Import snapshot file').setInputFiles({
    name: file.suggestedFilename(), mimeType: 'application/json', buffer: bytes,
  });
  await expect(draft).toHaveValue(bytes.toString());
  await page.getByRole('button', { name: 'Evaluate runner snapshot' }).click();
  await expect(page.getByTestId('report-context')).toContainText('https://synthetic.example');
  await expect(page.getByText('Example evaluation · synthetic evidence')).toBeVisible();
  const report = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download report JSON' }).click();
  const exported = JSON.parse(await readFile(await (await report).path(), 'utf8'));
  expect(exported).toMatchObject({ source: 'snapshot', synthetic: true, stale: false });
});

test('example puts missing proof before the score and clears it for a complete report', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Checking browser support…', { exact: true })).toHaveCount(0);
  const run = page.getByRole('button', { name: 'Run purpose-aware example' });
  await run.click();
  await expect(page.locator('#report')).toBeFocused();
  const gaps = page.getByRole('region', { name: 'Missing or unverified evidence' });
  await expect(gaps).toContainText('manage_cart');
  await expect(gaps).toContainText('3 of 4 tools');
  await expect(gaps).toContainText('visible change and read-back from the same run');
  const scoreCard = page.locator('.score-card');
  await expect(scoreCard).toContainText('94');
  await expect(scoreCard).toContainText('Needs proof');
  await expect(scoreCard.getByText('3 of 4 outcomes evidenced', { exact: true })).toBeVisible();
  expect(await gaps.evaluate(node => node.getBoundingClientRect().bottom <= document.querySelector('.score-card').getBoundingClientRect().top)).toBe(true);
  await page.locator('#profile').selectOption('operations');
  await expect(gaps).toContainText('manage_cart');
  await run.click();
  await expect(scoreCard).toContainText('Strong');
  await expect(scoreCard.getByText('4 of 4 outcomes evidenced', { exact: true })).toBeVisible();
  await expect(gaps).toHaveCount(0);
});

test('full fictional snapshot is editable and reruns with supplied schema and outcome changes', async ({page}) => {
  await mockWebMCP(page); await page.goto('/');
  await expect(page.getByText('Checking browser support…', {exact: true})).toHaveCount(0);
  await page.getByRole('button', {name: 'Edit full fictional sample snapshot'}).click();
  const field = page.getByLabel('Runner snapshot JSON');
  const sample = JSON.parse(await field.inputValue());
  expect(sample.tools).toHaveLength(4);
  sample.tools[0].inputSchema.additionalProperties = true;
  sample.tools[0].evidence.readBackVerified = false;
  await field.fill(JSON.stringify(sample));
  await expect(page.getByText('Setup changed. Run evaluation to refresh this report.')).toBeVisible();
  await page.getByRole('button', {name: 'Evaluate runner snapshot', exact: true}).click();
  const result = await call(page, 'get_latest_evaluation');
  expect(result.source).toBe('snapshot'); expect(result.stale).toBe(false);
  expect(result.synthetic).toBe(true);
  await expect(page.getByText('Example evaluation · synthetic evidence')).toBeVisible();
  expect(result.journey.some(row => row.tool === sample.tools[0].name && row.state === 'warn')).toBe(true);
  expect(result.outcomesEvidenced).toBe(2);
});


test('reported approval failure prominently blocks a high-scoring editable example', async ({ page }) => {
  await mockWebMCP(page); await page.goto('/');
  await expect(page.getByText('Checking browser support…', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit full fictional sample snapshot' }).click();
  const field = page.getByLabel('Runner snapshot JSON');
  const sample = JSON.parse(await field.inputValue());
  const cart = sample.tools.find(tool => tool.name === 'manage_cart');
  cart.evidence.visibleStateChanged = true; cart.evidence.readBackVerified = true;
  sample.tools.find(tool => tool.name === 'begin_checkout').evidence.humanConfirmationPreserved = false;
  await field.fill(JSON.stringify(sample));
  await page.getByRole('button', { name: 'Evaluate runner snapshot', exact: true }).click();
  const warning = page.getByTestId('approval-blocked');
  await expect(warning).toContainText('BLOCKED: Human approval boundary');
  await expect(warning).toContainText('regardless of its numeric evidence score');
  await expect(page.locator('.score-card')).toContainText('85');
  await expect(page.locator('.score-card')).toContainText('BLOCKED');
  expect(await warning.evaluate(node => node.getBoundingClientRect().bottom <= document.querySelector('.score-card').getBoundingClientRect().top)).toBe(true);
  expect((await call(page, 'get_latest_evaluation')).label).toBe('Blocked');
  await page.getByRole('button', { name: 'New evaluation' }).click();
  await expect(warning).toHaveCount(0);
  await expect(page.locator('.score-card')).toContainText('94');
  await expect(page.locator('.score-card')).toContainText('Needs proof');
});

test('full sample replacement keeps the prior runner draft when canceled and only replaces on approval', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByText('Checking browser support…', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit full fictional sample snapshot' }).click();
  const draft = page.getByLabel('Runner snapshot JSON');
  await draft.fill('uncommitted fictional draft');
  await page.getByRole('button', { name: 'Sample', exact: true }).click();
  const full = page.getByRole('button', { name: 'Edit full fictional sample snapshot' });
  await full.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Replace current work?' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('current runner snapshot');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(full).toBeFocused();
  await page.getByRole('button', { name: 'Runner snapshot', exact: true }).click();
  await expect(draft).toHaveValue('uncommitted fictional draft');
  await page.getByRole('button', { name: 'Sample', exact: true }).click();
  await full.press('Enter');
  await dialog.getByRole('button', { name: 'Replace with fictional sample' }).press('Enter');
  await expect(dialog).toBeHidden();
  expect(JSON.parse(await draft.inputValue()).tools).toHaveLength(4);
  await expect(draft).toBeFocused();
  await expect(page.getByText('Fictional sample copied for editing.', { exact: false })).toBeVisible();
});
