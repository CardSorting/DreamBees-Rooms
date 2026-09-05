'use client';

import type { SolanaWallet } from '@supabase/supabase-js';

type Provider = {
  publicKey?: { toBase58: () => string } | null;
  connect: () => Promise<unknown>;
  signIn?: SolanaWallet['signIn'];
  signMessage?: (message: Uint8Array, encoding?: string) => Promise<Uint8Array | { signature: Uint8Array }>;
};
type WalletWindow = Window & {
  phantom?: { solana?: Provider }; backpack?: Provider; solflare?: Provider; solana?: Provider;
};

export function installedSolanaWallets(): { name: string; provider: Provider }[] {
  if (typeof window === 'undefined') return [];
  const w = window as WalletWindow;
  const candidates = [
    { name: 'Phantom', provider: w.phantom?.solana },
    { name: 'Backpack', provider: w.backpack },
    { name: 'Solflare', provider: w.solflare },
    { name: 'Solana wallet', provider: w.solana },
  ];
  const seen = new Set<Provider>();
  return candidates.filter((item): item is { name: string; provider: Provider } => {
    if (!item.provider || seen.has(item.provider) || typeof item.provider.connect !== 'function') return false;
    seen.add(item.provider);
    return Boolean(item.provider.signIn || item.provider.signMessage);
  });
}

export async function connectSolanaWallet(provider: Provider): Promise<SolanaWallet> {
  await provider.connect();
  return {
    publicKey: provider.publicKey,
    signIn: provider.signIn?.bind(provider),
    signMessage: provider.signMessage ? async (message, encoding) => {
      const result = await provider.signMessage!(message, encoding);
      return result instanceof Uint8Array ? result : result.signature;
    } : undefined,
  };
}
