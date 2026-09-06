import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { parseWalletSummary } from '../src/lib/wallet-contract.ts';
import { observeWallet } from '../src/lib/wallet-observer.ts';
import { walletFixture, accountA, accountB } from './wallet-fixture.mjs';

test('wallet projection accepts complete outcomes and strips identifiers at every response level', () => {
  const fixture = walletFixture();
  const data = structuredClone(fixture);
  data.user_id = accountA; data.entries[0].user_id = accountB; data.balances[0].account_id = accountB;
  assert.deepEqual(parseWalletSummary(data), fixture);
  assert.equal(parseWalletSummary(data).entries[1].financial_result, 'loss');
});
test('wallet rejects inconsistent, malformed, duplicated and unbounded receipts before rendering', () => {
  for (const change of [
    d => { d.entries[0].net_amount = '208'; }, d => { d.entries[1].financial_result = 'gain'; },
    d => { d.entries[2].base_amount = '1'; }, d => { d.entries[3].refund_amount = '99'; },
    d => { d.entries[4].net_amount = '-100'; }, d => { d.entries[0].rank = 0; },
    d => { d.entries[0].asset_rank = 2; }, d => { d.entries[0].created_at = 'yesterday'; },
    d => { d.entries[0].entry_amount = '1e2'; }, d => { d.entries[0].base_amount = 200; },
    d => { d.entries[0].net_amount = '-0'; }, d => { d.balances[0].available = '-1'; },
    d => { d.balances[1].decimals = 0; }, d => { d.entries.push(d.entries[0]); },
    d => { d.entries = Array(51).fill(d.entries[0]); }, d => { delete d.entries; },
  ]) { const data = walletFixture(); change(data); assert.throws(() => parseWalletSummary(data), /invalid_wallet_receipt/); }
});
function harness() {
  const requests = [], states = [];
  let identity;
  const observer = observeWallet({ publish: state => states.push(state), subscribe: listener => { identity = listener; return () => {}; },
    fetcher: (_url, options) => new Promise(resolve => requests.push({ resolve, signal: options.signal })) });
  return { observer, requests, states, identity: id => identity(id) };
}
test('account switch, sign-out and late response bodies cannot restore another account wallet', async () => {
  const h = harness(); h.identity(accountA);
  const old = h.requests.at(-1);
  h.identity(accountB);
  assert.equal(old.signal.aborted, true);
  assert.deepEqual(h.states.at(-1), { status: 'loading', wallet: null });
  h.requests.at(-1).resolve(Response.json({ ...walletFixture(), entries: [] })); await setImmediate();
  old.resolve(Response.json(walletFixture())); await setImmediate();
  assert.equal(h.states.at(-1).wallet.entries.length, 0);
  h.identity(null);
  assert.deepEqual(h.states.at(-1), { status: 'guest', wallet: null });
  const requests = h.requests.length;
  await h.observer.refresh(); assert.equal(h.requests.length, requests, 'page restoration cannot reload a signed-out wallet');
  h.observer.stop();
});
test('repeated same-account auth events do not restart requests; conceal and stop invalidate pending work', async () => {
  const h = harness(); h.identity(accountA); const count = h.requests.length;
  h.identity(accountA); h.identity(accountA); assert.equal(h.requests.length, count);
  h.observer.conceal(); h.requests.at(-1).resolve(Response.json(walletFixture())); await setImmediate();
  assert.equal(h.states.at(-1).status, 'loading');
  void h.observer.refresh(); const pending = h.requests.at(-1);
  h.observer.stop(); const published = h.states.length;
  pending.resolve(Response.json(walletFixture())); await setImmediate();
  assert.equal(h.states.length, published);
});
test('wallet handles guest, outage, malformed or oversized bodies and recovers by explicit retry', async () => {
  for (const response of [new Response(null, { status: 401 }), new Response(null, { status: 503 }), Response.json({}),
    new Response(' '.repeat(131073), { headers: { 'content-type': 'application/json' } })]) {
    const h = harness(); const status = response.status;
    h.requests.at(-1).resolve(response); await setImmediate();
    assert.equal(h.states.at(-1).status, status === 401 ? 'guest' : 'error');
    const done = h.observer.refresh(); h.requests.at(-1).resolve(Response.json(walletFixture())); await done;
    assert.equal(h.states.at(-1).status, 'ready'); h.observer.stop();
  }
});
