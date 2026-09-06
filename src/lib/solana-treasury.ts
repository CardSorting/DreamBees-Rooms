import { createHash } from 'node:crypto';
import { isSolanaAsset, isSolanaBase58, solanaGenesis, type SolanaAsset } from './solana-contract.ts';
import type { SolanaRpc } from './solana-deposit.ts';

const system = '11111111111111111111111111111111';
const purposes = ['available', 'pools', 'bonuses', 'fees', 'reserved', 'total'] as const;
type Snapshot = {
  asset: SolanaAsset; genesis_hash: string; treasury: string; amounts: Record<typeof purposes[number], string>;
  transfer_count: string; queued_count: string; signed_count: string; deposit_slot: string; reconciled: boolean;
};
function object(v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object' && !Array.isArray(v); }
function integer(v: unknown): v is number { return typeof v === 'number' && Number.isSafeInteger(v) && v >= 0; }
function decimal(v: unknown): v is string { return typeof v === 'string' && v.length <= 30 && /^(0|[1-9][0-9]*)$/.test(v); }
function snapshot(value: unknown, asset: SolanaAsset): Snapshot {
  if (!object(value) || value.asset !== asset || value.genesis_hash !== solanaGenesis[asset]
    || !isSolanaBase58(value.treasury, 32) || value.treasury === system || !object(value.amounts)
    || purposes.some(p => !decimal((value.amounts as Record<string, unknown>)[p]))
    || !decimal(value.transfer_count) || !decimal(value.queued_count) || !decimal(value.signed_count)
    || !decimal(value.deposit_slot) || BigInt(value.deposit_slot) > BigInt(Number.MAX_SAFE_INTEGER)
    || typeof value.reconciled !== 'boolean') throw new Error('invalid_treasury_snapshot');
  const amounts = Object.fromEntries(purposes.map(p => [p, (value.amounts as Record<string, string>)[p]])) as Snapshot['amounts'];
  if (purposes.filter(p => p !== 'total').reduce((sum, p) => sum + BigInt(amounts[p]), 0n) !== BigInt(amounts.total)) throw new Error('invalid_treasury_snapshot');
  return { asset, genesis_hash: solanaGenesis[asset], treasury: value.treasury, amounts,
    transfer_count: value.transfer_count, queued_count: value.queued_count, signed_count: value.signed_count,
    deposit_slot: value.deposit_slot, reconciled: value.reconciled };
}

// Read-only observations bracketed by consistent database snapshots. This does
// not establish a single atomic state across PostgreSQL and two independent RPCs.
// No returned status authorizes a payment, refund, balance edit or activation.
export async function observeSolanaTreasury(input: {
  asset: SolanaAsset; rpcs: readonly [SolanaRpc, SolanaRpc]; readSnapshot: () => Promise<unknown>;
}) {
  const { asset, readSnapshot } = input;
  const [first, second] = input.rpcs;
  if (!isSolanaAsset(asset)) throw new Error('invalid_asset');
  if (input.rpcs.length !== 2 || first === second) throw new Error('independent_rpc_required');
  const raw = await readSnapshot();
  if (raw === null) return { state: 'custody_not_configured' as const, asset };
  const before = snapshot(raw, asset);
  const fingerprint = createHash('sha256').update(JSON.stringify(before)).digest('hex');
  const base = { asset, snapshot_hash: fingerprint, liabilities: before.amounts, queued_count: before.queued_count, signed_count: before.signed_count };
  if (!before.reconciled) return { ...base, state: 'requires_reconciliation' as const, reason: 'ledger_mismatch' as const };
  const rpcs = [first, second];
  const slots = await Promise.all(rpcs.map(async rpc => {
    if (await rpc('getGenesisHash', []) !== before.genesis_hash) throw new Error('wrong_network');
    const slot = await rpc('getSlot', [{ commitment: 'finalized' }]);
    if (!integer(slot) || slot === 0) throw new Error('invalid_treasury_evidence');
    return slot;
  }));
  const minContextSlot = Math.max(...slots, Number(before.deposit_slot));
  const observations = await Promise.all(rpcs.map(async rpc => {
    const response = await rpc('getAccountInfo', [before.treasury, { commitment: 'finalized', encoding: 'base64', minContextSlot }]);
    if (!object(response) || !object(response.context) || !integer(response.context.slot) || response.context.slot < minContextSlot
      || !object(response.value) || response.value.owner !== system || response.value.executable !== false || response.value.space !== 0
      || !Array.isArray(response.value.data) || response.value.data.length !== 2 || response.value.data[0] !== '' || response.value.data[1] !== 'base64'
      || !integer(response.value.lamports)) throw new Error('invalid_treasury_evidence');
    return { slot: response.context.slot, lamports: String(response.value.lamports) };
  }));
  const afterRaw = await readSnapshot();
  if (afterRaw === null || JSON.stringify(snapshot(afterRaw, asset)) !== JSON.stringify(before)) {
    return { ...base, state: 'requires_reconciliation' as const, reason: 'ledger_changed' as const, observations };
  }
  if (observations[0].lamports !== observations[1].lamports) {
    return { ...base, state: 'requires_reconciliation' as const, reason: 'rpc_disagreement' as const, observations };
  }
  const difference = (BigInt(observations[0].lamports) - BigInt(before.amounts.total)).toString();
  const report = { ...base, observations, difference };
  if (before.signed_count !== '0') return { ...report, state: 'requires_reconciliation' as const, reason: 'signed_withdrawals_pending' as const };
  if (difference !== '0') return { ...report, state: 'requires_reconciliation' as const,
    reason: BigInt(difference) < 0n ? 'shortfall' as const : 'unallocated_surplus' as const };
  return { ...report, state: 'matched_observation' as const };
}
