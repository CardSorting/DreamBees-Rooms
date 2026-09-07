import { parseWalletSummary } from './wallet-contract.ts';
import type { WalletSummary } from './money.ts';
export type AccountWallet = WalletSummary & { accountId: string; walletId: string; honey: string; drip: { amount: number; cap: number; welcome: number; nextAt: string | null; verified: boolean } };
export function parseAccountWallet(value: unknown, accountId: string): AccountWallet {
 const v = value as AccountWallet;
 if (!v || v.accountId !== accountId || typeof v.walletId !== 'string' || !/^\d+$/.test(v.honey) || !v.drip || v.drip.amount !== 20 || v.drip.cap !== 100 || v.drip.welcome !== 100 || typeof v.drip.verified !== 'boolean' || (v.drip.nextAt !== null && !Number.isFinite(Date.parse(v.drip.nextAt)))) throw new Error('Account wallet could not be verified');
 return { ...parseWalletSummary(value), accountId: v.accountId, walletId: v.walletId, honey: v.honey, drip: v.drip };
}
