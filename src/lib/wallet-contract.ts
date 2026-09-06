import { assets, type Asset, type EntryReceipt, type WalletSummary } from './money.ts';

const maxAmount = 9223372036854775807n;
function fail(): never { throw new Error('invalid_wallet_receipt'); }
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail();
  return value as Record<string, unknown>;
}
function text(value: unknown, limit: number): string {
  if (typeof value !== 'string' || !value.length || value.length > limit) return fail();
  return value;
}
function id(value: unknown): string {
  const v = text(value, 36);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v)) return fail();
  return v;
}
function asset(value: unknown): Asset {
  if (!assets.includes(value as Asset)) return fail();
  return value as Asset;
}
function amount(value: unknown, signed = false, maximum = maxAmount): string {
  const v = text(value, 21);
  if (!(signed ? /^(0|-?[1-9][0-9]*)$/ : /^(0|[1-9][0-9]*)$/).test(v)
    || BigInt(v) > maximum || BigInt(v) < -maximum) return fail();
  return v;
}
function date(value: unknown): string {
  const v = text(value, 40);
  if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(v) || !Number.isFinite(Date.parse(v))) return fail();
  return v;
}
function list(value: unknown, limit: number): unknown[] {
  if (!Array.isArray(value) || value.length > limit) return fail();
  return value;
}
function unique(values: string[]) { if (new Set(values).size !== values.length) fail(); }
function receipt(value: unknown): EntryReceipt {
  const r = record(value);
  const result: EntryReceipt = {
    id: id(r.id), battle_id: id(r.battle_id), title: text(r.title, 240), asset: asset(r.asset), created_at: date(r.created_at),
    state: r.state as EntryReceipt['state'], rank: r.rank as number | null, asset_rank: r.asset_rank as number | null,
    outcome: r.outcome as EntryReceipt['outcome'], financial_result: r.financial_result as EntryReceipt['financial_result'],
    entry_amount: amount(r.entry_amount), base_amount: amount(r.base_amount), bonus_amount: amount(r.bonus_amount), refund_amount: amount(r.refund_amount),
    returned_amount: r.returned_amount === null ? null : amount(r.returned_amount, false, maxAmount * 2n),
    net_amount: r.net_amount === null ? null : amount(r.net_amount, true, maxAmount * 2n),
  };
  const stake = BigInt(result.entry_amount), base = BigInt(result.base_amount), bonus = BigInt(result.bonus_amount), refund = BigInt(result.refund_amount);
  if (stake === 0n) fail();
  if (result.state === 'open' || result.state === 'locked') {
    if (result.outcome !== 'pending' || result.financial_result !== 'pending' || result.returned_amount !== null || result.net_amount !== null
      || result.rank !== null || result.asset_rank !== null || base !== 0n || bonus !== 0n || refund !== 0n) fail();
  } else {
    if (result.returned_amount === null || result.net_amount === null) return fail();
    const returned = BigInt(result.returned_amount), net = BigInt(result.net_amount);
    if (returned !== base + bonus + refund || net !== returned - stake
      || result.financial_result !== (net < 0n ? 'loss' : net > 0n ? 'gain' : 'break_even')) fail();
    if (result.state === 'cancelled') {
      if (result.outcome !== 'refunded' || refund !== stake || base !== 0n || bonus !== 0n || result.rank !== null || result.asset_rank !== null) fail();
    } else if (result.state === 'settled') {
      if (!Number.isInteger(result.rank) || result.rank! < 1 || result.rank! > 1000 || !Number.isInteger(result.asset_rank)
        || result.asset_rank! < 1 || result.asset_rank! > result.rank! || refund !== 0n
        || !['prize', 'no_prize'].includes(result.outcome) || (result.outcome === 'no_prize' && returned !== 0n)) fail();
    } else fail();
  }
  return result;
}

// Project an explicit DTO at both API and browser boundaries. Unknown fields
// (including accidentally added user/account identifiers) are never forwarded.
export function parseWalletSummary(value: unknown): WalletSummary {
  const data = record(value);
  const balances = list(data.balances, 3).map(value => {
    const r = record(value), code = asset(r.asset);
    if (r.decimals !== (code === 'CREDITS' ? 0 : 9) || typeof r.entry_enabled !== 'boolean') fail();
    return { asset: code, decimals: r.decimals as number, available: amount(r.available), entry_enabled: r.entry_enabled as boolean };
  });
  if (balances.length !== 3) fail();
  unique(balances.map(r => r.asset));
  const activity = list(data.activity, 50).map(value => {
    const r = record(value);
    if (typeof r.incoming !== 'boolean') fail();
    const principal = amount(r.amount);
    if (principal === '0') fail();
    return { id: id(r.id), asset: asset(r.asset), amount: principal, kind: text(r.kind, 64), created_at: date(r.created_at), incoming: r.incoming as boolean };
  });
  const entries = list(data.entries, 50).map(receipt);
  unique(activity.map(r => r.id)); unique(entries.map(r => r.id)); unique(entries.map(r => r.battle_id));
  return { balances, activity, entries };
}
