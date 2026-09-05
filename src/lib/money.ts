export type Asset = 'CREDITS' | 'SOL_DEVNET' | 'SOL';
export const assets: Asset[] = ['CREDITS', 'SOL_DEVNET', 'SOL'];
export function formatAmount(raw: string, asset: Asset) {
  const amount = BigInt(raw);
  if (asset === 'CREDITS') return `${amount.toLocaleString('en-US')} credits`;
  const whole = amount / 1_000_000_000n;
  const fraction = (amount % 1_000_000_000n).toString().padStart(9, '0').replace(/0+$/, '');
  return `${whole.toLocaleString('en-US')}${fraction ? `.${fraction}` : ''} ${asset === 'SOL_DEVNET' ? 'devnet SOL' : 'SOL'}`;
}
export type WalletSummary = {
  balances: { asset: Asset; decimals: number; available: string; entry_enabled: boolean }[];
  activity: { id: string; asset: Asset; amount: string; kind: string; created_at: string; incoming: boolean }[];
};
export type Battle = {
  id: string; title: string; slug: string; state: string; capacity: number; entrants: number;
  opens_at: string; closes_at: string; entered_asset: Asset | null;
  pools: { asset: Asset; entry_amount: string; fee_bps: number; prize_bps: number[]; pool: string; bonus: string; enabled: boolean }[];
};
