const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

// A base58 regex alone accepts out-of-range keys and signatures. Check the
// decoded width, including leading zero bytes. This is not signature proof.
export function isSolanaBase58(value: unknown, width: 32 | 64): value is string {
  if (typeof value !== 'string' || value.length < width || value.length > (width === 32 ? 44 : 88)) return false;
  let number = 0n;
  let zeros = 0;
  for (const character of value) {
    const digit = alphabet.indexOf(character);
    if (digit < 0) return false;
    number = number * 58n + BigInt(digit);
  }
  while (value[zeros] === '1') zeros++;
  let bytes = 0;
  while (number > 0n) { bytes++; number >>= 8n; }
  return zeros + bytes === width;
}

export const solanaGenesis = {
  SOL: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
  SOL_DEVNET: 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',
} as const;
export type SolanaAsset = keyof typeof solanaGenesis;

export function isSolanaAsset(value: unknown): value is SolanaAsset {
  return value === 'SOL' || value === 'SOL_DEVNET';
}

type Identity = {
  provider?: unknown;
  user_id?: unknown;
  identity_data?: { sub?: unknown };
  provider_id?: unknown;
};

// Only pass identities returned by server-validated Supabase Auth. Neither
// user_metadata nor an injected wallet's publicKey establishes ownership.
export function verifiedSolanaAddresses(user: { id: string; identities?: Identity[] }): string[] {
  const addresses = (user.identities ?? []).flatMap(identity => {
    if (identity.user_id !== user.id) return [];
    if (identity.provider !== 'web3' && identity.provider !== 'solana') return [];

    const raw = typeof identity.identity_data?.sub === 'string'
      ? identity.identity_data.sub
      : (typeof identity.provider_id === 'string' ? identity.provider_id : '');

    const cleaned = raw.replace(/^web3:solana:/, '').replace(/^solana:/, '');
    return isSolanaBase58(cleaned, 32) ? [cleaned] : [];
  });
  return [...new Set(addresses)];
}

export function maskSolanaAddress(address: unknown): string {
  if (typeof address !== 'string' || !isSolanaBase58(address, 32)) return 'Anonymous';
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}

export function maskDepositSignature(signature: unknown): string {
  if (typeof signature !== 'string' || !isSolanaBase58(signature, 64)) return '';
  return `${signature.slice(0, 6)}...${signature.slice(-6)}`;
}

