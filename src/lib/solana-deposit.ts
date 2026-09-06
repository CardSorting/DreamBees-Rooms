import { isSolanaAsset, isSolanaBase58, solanaGenesis, type SolanaAsset } from './solana-contract.ts';

export type SolanaRpc = (method: string, params: unknown[]) => Promise<unknown>;
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function unsigned(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
const system = '11111111111111111111111111111111';
const computeBudget = 'ComputeBudget111111111111111111111111111111';

// Restricted native-transfer verifier. RPC evidence remains a trusted input;
// malformed responses and rounded JSON integers must never produce a credit.
export async function verifySolanaDeposit(input: {
  rpc: SolanaRpc; asset: SolanaAsset; expectedGenesis: string; signature: string; sender: string; treasury: string;
}) {
  const { rpc, asset, signature, sender, treasury, expectedGenesis } = input;
  if (!isSolanaAsset(asset) || expectedGenesis !== solanaGenesis[asset]) throw new Error('wrong_network');
  if (!isSolanaBase58(signature, 64) || !isSolanaBase58(sender, 32) || !isSolanaBase58(treasury, 32)
    || sender === treasury || sender === system || treasury === system) throw new Error('invalid_deposit');
  if (await rpc('getGenesisHash', []) !== expectedGenesis) throw new Error('wrong_network');
  const tx = await rpc('getTransaction', [signature, { commitment: 'finalized', encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }]);
  if (tx === null) throw new Error('awaiting_finality');
  if (!object(tx) || !unsigned(tx.slot) || tx.slot === 0 || (tx.version !== 'legacy' && tx.version !== 0)
    || !object(tx.meta) || tx.meta.err !== null || !unsigned(tx.meta.fee)
    || (tx.meta.innerInstructions !== null && (!Array.isArray(tx.meta.innerInstructions) || tx.meta.innerInstructions.length !== 0))
    || !object(tx.transaction) || !Array.isArray(tx.transaction.signatures)
    || tx.transaction.signatures[0] !== signature || !tx.transaction.signatures.every(item => isSolanaBase58(item, 64))
    || !object(tx.transaction.message)) throw new Error('invalid_transaction');
  const { accountKeys, instructions } = tx.transaction.message;
  if (!Array.isArray(accountKeys) || accountKeys.length < 2 || accountKeys.length > 256
    || !accountKeys.every(key => object(key) && isSolanaBase58(key.pubkey, 32) && typeof key.signer === 'boolean' && typeof key.writable === 'boolean')
    || new Set(accountKeys.map(key => key.pubkey)).size !== accountKeys.length
    || tx.transaction.signatures.length !== accountKeys.filter(key => key.signer).length
    || accountKeys[0].signer !== true || accountKeys[0].writable !== true) throw new Error('invalid_transaction');
  const sourceIndex = accountKeys.findIndex(key => key.pubkey === sender);
  const treasuryIndex = accountKeys.findIndex(key => key.pubkey === treasury);
  if (sourceIndex < 0 || !accountKeys[sourceIndex].signer || !accountKeys[sourceIndex].writable) throw new Error('sender_not_signer');
  // The treasury cannot pay this transaction's fee or act as another signer.
  if (treasuryIndex <= 0 || !accountKeys[treasuryIndex].writable || accountKeys[treasuryIndex].signer) throw new Error('transfer_mismatch');
  if (!Array.isArray(instructions) || instructions.length < 1 || instructions.length > 5
    || !instructions.every(instruction => object(instruction) && [system, computeBudget].includes(instruction.programId as string))) throw new Error('unsupported_transaction');
  const transfers = instructions.filter(instruction => instruction.programId === system);
  if (transfers.length !== 1) throw new Error('unsupported_transaction');
  const parsed = transfers[0].parsed;
  if (!object(parsed) || parsed.type !== 'transfer' || !object(parsed.info)
    || parsed.info.source !== sender || parsed.info.destination !== treasury
    || !unsigned(parsed.info.lamports) || parsed.info.lamports === 0) throw new Error('transfer_mismatch');
  const { preBalances, postBalances } = tx.meta;
  if (!Array.isArray(preBalances) || !Array.isArray(postBalances)
    || preBalances.length !== accountKeys.length || postBalances.length !== accountKeys.length
    || !preBalances.every(unsigned) || !postBalances.every(unsigned)) throw new Error('invalid_balances');
  const amount = BigInt(parsed.info.lamports);
  // Check every account, including an optional separate fee payer, so that the
  // recorded principal is exactly the treasury's actual lamport increase.
  for (let index = 0; index < accountKeys.length; index++) {
    const expected = (index === treasuryIndex ? amount : 0n) - (index === sourceIndex ? amount : 0n)
      - (index === 0 ? BigInt(tx.meta.fee) : 0n);
    if (BigInt(postBalances[index]) - BigInt(preBalances[index]) !== expected) throw new Error('balance_mismatch');
  }
  return { amount: amount.toString(), slot: tx.slot };
}

export async function verifyWitnessedSolanaTransfer(input: Omit<Parameters<typeof verifySolanaDeposit>[0], 'rpc'> & {
  rpcs: readonly [SolanaRpc, SolanaRpc];
}) {
  if (input.rpcs.length !== 2 || input.rpcs[0] === input.rpcs[1]) throw new Error('independent_rpc_required');
  const [first, second] = await Promise.all(input.rpcs.map(rpc => verifySolanaDeposit({ ...input, rpc })));
  if (first.amount !== second.amount || first.slot !== second.slot) throw new Error('rpc_evidence_disagreement');
  return first;
}
