import { isSolanaAsset, solanaGenesis, type SolanaAsset } from './solana-contract.ts';
import type { SolanaRpc } from './solana-deposit.ts';
import { verifySignedSolanaWithdrawal } from './solana-signed-transaction.ts';

export type WithdrawalSnapshot = {
  id: string; asset: SolanaAsset; address: string; amount: string; state: string;
  signature: string | null; last_valid_block_height: string | null; signed_transaction_hash: string | null;
};
function uuid(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
type SaveCommand = Readonly<{ p_id: string; p_token: string; p_signature: string; p_transaction: string; p_last_valid_block_height: string }>;

// The snapshot/configuration MUST come from restricted database reads. The
// supplied payload has no authority over recipient, amount, network or treasury.
// Only the final, validated command reaches the injected persistence boundary.
export async function persistVerifiedSolanaWithdrawal(input: {
  snapshot: WithdrawalSnapshot;
  config: { asset: SolanaAsset; genesis_hash: string; treasury: string; processing_enabled: boolean };
  payload: unknown; rpcs: readonly [SolanaRpc, SolanaRpc]; save: (command: SaveCommand) => Promise<void>;
}) {
  const { id, asset, address, amount, state, signature: storedSignature, last_valid_block_height: storedHeight, signed_transaction_hash: storedHash } = input.snapshot;
  const { asset: configuredAsset, genesis_hash: genesis, treasury, processing_enabled: processing } = input.config;
  const { payload } = input;
  // Snapshot function references too: validation must not be followed by a
  // different callback or a changed command while witnesses are awaited.
  const [first, second] = input.rpcs;
  const save = input.save;
  if (!uuid(id) || !isSolanaAsset(asset) || configuredAsset !== asset || genesis !== solanaGenesis[asset]
    || !object(payload) || Object.keys(payload).sort().join(',') !== 'last_valid_block_height,lease_token,signature,signed_transaction'
    || !uuid(payload.lease_token) || typeof payload.signature !== 'string' || typeof payload.signed_transaction !== 'string'
    || typeof payload.last_valid_block_height !== 'string' || payload.last_valid_block_height.length > 16
    || !/^[1-9][0-9]*$/.test(payload.last_valid_block_height) || BigInt(payload.last_valid_block_height) > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('invalid_withdrawal_payload');
  if (input.rpcs.length !== 2 || first === second) throw new Error('independent_rpc_required');
  if (!['queued', 'signed', 'confirmed'].includes(state)) throw new Error('withdrawal_not_processable');
  const command = Object.freeze({ p_id: id, p_token: payload.lease_token, p_signature: payload.signature,
    p_transaction: payload.signed_transaction, p_last_valid_block_height: payload.last_valid_block_height });
  if (state !== 'queued' && (storedSignature !== command.p_signature || storedHeight !== command.p_last_valid_block_height
    || typeof storedHash !== 'string' || storedHash.length !== 64)) throw new Error('signed_transaction_conflict');
  const verified = await verifySignedSolanaWithdrawal({ signedTransaction: command.p_transaction, signature: command.p_signature,
    treasury, destination: address, amount, expectedWireHash: state === 'queued' ? undefined : storedHash! });
  if (state === 'queued') {
    if (processing !== true) throw new Error('withdrawal_processing_disabled');
    await Promise.all([first, second].map(async rpc => {
      if (await rpc('getGenesisHash', []) !== genesis) throw new Error('wrong_network');
      const result = await rpc('isBlockhashValid', [verified.blockhash, { commitment: 'finalized' }]);
      if (!object(result) || !object(result.context) || !Number.isSafeInteger(result.context.slot) || (result.context.slot as number) <= 0
        || result.value !== true) throw new Error('withdrawal_blockhash_not_validated');
    }));
  }
  // SQL independently checks current processing state, lease and receipt. An
  // already persisted exact retry can survive chain expiry or an RPC outage.
  await save(command);
  return { id, signature: verified.signature, wireHash: verified.wireHash, blockhash: verified.blockhash };
}
