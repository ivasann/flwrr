import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, resolve} from 'node:path';
import test from 'node:test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = path => readFileSync(resolve(root, path), 'utf8');

test('generated Pages Worker matches the build script inputs', () => {
  const modules = [
    ['json', 'json'],
    ['auth', 'handleAuth,verifySession'],
    ['vault', 'journalVault'],
    ['billing', 'handleBilling,regionalPrice']
  ];
  let expected = '';
  for (const [name, exports] of modules) {
    const source = read(`backend/src/${name}.js`)
      .replace(/^import .*$/gm, '')
      .replaceAll('export ', '');
    expected += `const {${exports}}=(()=>{\n${source}\nreturn {${exports}};})();\n`;
  }
  expected += read('pages-router.js');
  assert.equal(read('frontend/_worker.js'), expected,
    'Run python build-pages.py and commit the regenerated Pages Worker.');
});

test('source and generated health checks require the eight base tables and no Dodo payment table', () => {
  const tables = [
    'users', 'oauth_attempts', 'sessions', 'account_deletions',
    'journal_vaults', 'entitlements', 'webhook_events', 'razorpay_orders'
  ];
  for (const path of ['pages-router.js', 'frontend/_worker.js']) {
    const source = read(path);
    const match = source.match(/SELECT COUNT\(\*\) AS n FROM sqlite_master WHERE type='table' AND name IN \(([^)]*)\)/);
    assert.ok(match, `${path} must contain the production schema health query`);
    const actual = [...match[1].matchAll(/'([^']+)'/g)].map(value => value[1]);
    assert.deepEqual(actual, tables, `${path} must guard the eight base tables`);
    assert.match(source, /r\.n!==8/, `${path} must require the eight-table base schema`);
    assert.doesNotMatch(source, /dodo_payments/, `${path} must not require a Dodo payment table`);
    assert.doesNotMatch(source, /release:26/, `${path} must report one release number`);
  }
});

test('generated Worker retains Razorpay, Dodo and journal/auth handlers', () => {
  const worker = read('frontend/_worker.js');
  for (const marker of [
    '/api/billing/checkout', '/api/billing/verify', '/api/billing/entitlement',
    '/api/billing/webhooks/razorpay', 'verifyRazorpaySignature',
    'verifyRazorpayWebhookSignature', 'payment.status !== \"captured\"',
    'refund.processed', '/api/billing/dodo/confirm', 'verifyDodoPayment',
    '/api/billing/webhooks/dodo', 'verifyDodoWebhookSignature',
    'handleAuth', 'journalVault', '/api/features', '/api/journal-vault'
  ]) assert.ok(worker.includes(marker), `Generated Worker is missing ${marker}`);
  for (const marker of ['webhooks/polar', 'verifyPolarSignature'])
    assert.ok(!worker.includes(marker), `Generated Worker still ships retired billing code: ${marker}`);
});
