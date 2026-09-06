export type Asset = 'CREDITS' | 'SOL_DEVNET' | 'SOL';
export const assets: Asset[] = ['CREDITS', 'SOL_DEVNET', 'SOL'];
export function formatAmount(raw: string, asset: Asset) {
  const signed = BigInt(raw);
  const sign = signed < 0n ? '−' : '';
  const amount = signed < 0n ? -signed : signed;
  if (asset === 'CREDITS') return `${sign}${amount.toLocaleString('en-US')} credits`;
  const whole = amount / 1_000_000_000n;
  const fraction = (amount % 1_000_000_000n).toString().padStart(9, '0').replace(/0+$/, '');
  return `${sign}${whole.toLocaleString('en-US')}${fraction ? `.${fraction}` : ''} ${asset === 'SOL_DEVNET' ? 'devnet SOL' : 'SOL'}`;
}
export type EntryReceipt = {
  id: string; battle_id: string; title: string; asset: Asset; created_at: string;
  state: 'open' | 'locked' | 'settled' | 'cancelled'; rank: number | null; asset_rank: number | null;
  outcome: 'pending' | 'prize' | 'no_prize' | 'refunded'; financial_result: 'pending' | 'gain' | 'loss' | 'break_even';
  entry_amount: string; base_amount: string; bonus_amount: string; refund_amount: string;
  returned_amount: string | null; net_amount: string | null;
};
export type WalletSummary = {
  balances: { asset: Asset; decimals: number; available: string; entry_enabled: boolean }[];
  activity: { id: string; asset: Asset; amount: string; kind: string; created_at: string; incoming: boolean }[];
  entries: EntryReceipt[];
};
export type Battle = {
  id: string; title: string; slug: string; state: string; capacity: number; entrants: number;
  opens_at: string; closes_at: string; entered_asset: Asset | null;
  pools: { asset: Asset; entry_amount: string; fee_bps: number; prize_bps: number[]; pool: string; bonus: string; enabled: boolean }[];
};
