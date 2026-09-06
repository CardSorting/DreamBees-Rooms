import assert from 'node:assert/strict';
import test from 'node:test';
import { observeSolanaTreasury } from '../src/lib/solana-treasury.ts';
import { solanaGenesis } from '../src/lib/solana-contract.ts';

const asset = 'SOL_DEVNET';
const fixture = () => ({ asset, genesis_hash: solanaGenesis[asset], treasury: '4'.repeat(44),
  amounts: { available: '600', pools: '200', bonuses: '50', fees: '50', reserved: '100', total: '1000' },
  transfer_count: '5', queued_count: '1', signed_count: '0', deposit_slot: '120', reconciled: true });
function witness({ balance = 1000, slot = 130, accountChange = () => {} } = {}) {
  return async (method, params) => {
    if (method === 'getGenesisHash') return solanaGenesis[asset];
    if (method === 'getSlot') { assert.deepEqual(params, [{ commitment: 'finalized' }]); return 125; }
    assert.equal(method, 'getAccountInfo');
    assert.deepEqual(params, ['4'.repeat(44), { commitment: 'finalized', encoding: 'base64', minContextSlot: 125 }]);
    const value = { lamports: balance, owner: '11111111111111111111111111111111', executable: false, space: 0, data: ['', 'base64'] };
    accountChange(value);
    return { context: { slot }, value };
  };
}
function inspect(overrides = {}) { return observeSolanaTreasury({ asset, rpcs: [witness(), witness()], readSnapshot: async () => fixture(), ...overrides }); }
test('treasury observes all internal liabilities, including fees and reservations, without exposing customer IDs', async () => {
  const result = await inspect();
  assert.equal(result.state, 'matched_observation'); assert.equal(result.difference, '0');
  assert.deepEqual(result.liabilities, fixture().amounts); assert.match(result.snapshot_hash, /^[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(result).includes('user_id'), false);
});
test('treasury surfaces shortfall, surplus and pending signed withdrawals without authorizing financial action', async () => {
  for (const [balance, reason] of [[999, 'shortfall'], [1001, 'unallocated_surplus']]) {
    const result = await inspect({ rpcs: [witness({ balance }), witness({ balance })] });
    assert.equal(result.state, 'requires_reconciliation'); assert.equal(result.reason, reason);
  }
  const result = await inspect({ readSnapshot: async () => ({ ...fixture(), signed_count: '1' }) });
  assert.equal(result.reason, 'signed_withdrawals_pending');
});
test('ledger changes, mismatches and witness disagreements fail closed', async () => {
  let reads = 0;
  assert.equal((await inspect({ readSnapshot: async () => ({ ...fixture(), transfer_count: String(++reads) }) })).reason, 'ledger_changed');
  assert.equal((await inspect({ readSnapshot: async () => ({ ...fixture(), reconciled: false }) })).reason, 'ledger_mismatch');
  assert.equal((await inspect({ rpcs: [witness(), witness({ balance: 1001 })] })).reason, 'rpc_disagreement');
  assert.equal((await inspect({ readSnapshot: async () => null })).state, 'custody_not_configured');
});
test('treasury rejects malformed, stale, unsafe, wrong-program and wrong-chain account evidence', async () => {
  for (const options of [{ balance: Number.MAX_SAFE_INTEGER + 1 }, { balance: -1 }, { slot: 124 },
    { accountChange: v => { v.owner = '3'.repeat(44); } }, { accountChange: v => { v.executable = true; } },
    { accountChange: v => { v.data = ['AA==', 'base64']; } }, { accountChange: v => { v.space = 1; } }]) {
    await assert.rejects(inspect({ rpcs: [witness(), witness(options)] }), /invalid_treasury_evidence/);
  }
  await assert.rejects(inspect({ rpcs: [witness(), async () => 'wrong-network'] }), /wrong_network/);
  await assert.rejects(inspect({ rpcs: [witness(), async () => { throw new Error('unavailable'); }] }), /unavailable/);
  const rpc = witness(); await assert.rejects(inspect({ rpcs: [rpc, rpc] }), /independent_rpc_required/);
});
test('treasury snapshots require canonical exact amounts and a consistent liability sum', async () => {
  for (const change of [s => { s.amounts.total = '999'; }, s => { s.amounts.total = 1000; },
    s => { s.amounts.fees = '-1'; }, s => { s.asset = 'SOL'; }, s => { s.deposit_slot = '9007199254740992'; }]) {
    const s = fixture(); change(s); await assert.rejects(inspect({ readSnapshot: async () => s }), /invalid_treasury_snapshot/);
  }
});
