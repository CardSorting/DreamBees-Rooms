type Rpc = (method: string, params: unknown[]) => Promise<unknown>;
type ParsedTransfer = {
  slot: number;
  meta: { err: unknown; innerInstructions?: unknown[] } | null;
  transaction: { signatures: string[]; message: {
    accountKeys: { pubkey: string; signer: boolean }[];
    instructions: { programId: string; parsed?: { type: string; info: { source: string; destination: string; lamports: number } } }[];
  } };
};

// Intentionally accepts only a standalone native System transfer. Arbitrary
// programs, CPI, token transfers, failed transactions, and imprecise JSON amounts
// cannot turn into a credit to the ledger.
export async function verifySolanaDeposit(input: {
  rpc: Rpc; expectedGenesis: string; signature: string; sender: string; treasury: string;
}) {
  const { rpc, signature, sender, treasury, expectedGenesis } = input;
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature) || sender === treasury || !expectedGenesis) throw new Error('invalid_deposit');
  if (await rpc('getGenesisHash', []) !== expectedGenesis) throw new Error('wrong_network');
  const tx = await rpc('getTransaction', [signature, { commitment: 'finalized', encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]) as ParsedTransfer | null;
  if (!tx) throw new Error('awaiting_finality');
  if (!tx.meta || tx.meta.err !== null || !Number.isSafeInteger(tx.slot) || tx.slot <= 0 ||
      tx.transaction.signatures[0] !== signature || (tx.meta.innerInstructions?.length ?? 0) > 0) throw new Error('invalid_transaction');
  const message = tx.transaction.message;
  if (!message.accountKeys.some(key => key.pubkey === sender && key.signer)) throw new Error('sender_not_signer');
  const transfers = message.instructions.filter(instruction => instruction.programId === '11111111111111111111111111111111');
  if (transfers.length !== 1 || message.instructions.some(instruction => !['11111111111111111111111111111111','ComputeBudget111111111111111111111111111111'].includes(instruction.programId))) throw new Error('unsupported_transaction');
  const parsed = transfers[0].parsed;
  if (parsed?.type !== 'transfer' || parsed.info.source !== sender || parsed.info.destination !== treasury ||
      !Number.isSafeInteger(parsed.info.lamports) || parsed.info.lamports <= 0) throw new Error('transfer_mismatch');
  return { amount: BigInt(parsed.info.lamports).toString(), slot: tx.slot };
}
