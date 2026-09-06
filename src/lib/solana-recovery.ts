import { isSolanaAsset, isSolanaBase58, solanaGenesis, type SolanaAsset } from './solana-contract.ts';
import { verifyWitnessedSolanaTransfer, type SolanaRpc } from './solana-deposit.ts';
import { verifySignedSolanaWithdrawal } from './solana-signed-transaction.ts';

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function unsigned(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

// Evidence-only observer for recent-blockhash native transfers. It has no
// signing, broadcasting, database mutation, refund, or replacement capability.
export async function observeSolanaWithdrawal(input: {
  rpcs: readonly [SolanaRpc, SolanaRpc]; asset: SolanaAsset; expectedGenesis: string;
  signature: string; treasury: string; address: string; amount: string; lastValidBlockHeight: string; signedTransactionHash: string;
}) {
  const { rpcs, asset, expectedGenesis, signature, treasury, address, amount, lastValidBlockHeight, signedTransactionHash } = input;
  if (rpcs.length !== 2 || rpcs[0] === rpcs[1]) throw new Error('independent_rpc_required');
  if (!isSolanaAsset(asset) || expectedGenesis !== solanaGenesis[asset]) throw new Error('wrong_network');
  if (!isSolanaBase58(signature, 64) || !isSolanaBase58(treasury, 32) || !isSolanaBase58(address, 32)
    || treasury === address || treasury === '11111111111111111111111111111111' || address === '11111111111111111111111111111111'
    || typeof amount !== 'string' || amount.length > 16 || !/^[1-9][0-9]*$/.test(amount) || BigInt(amount) > BigInt(Number.MAX_SAFE_INTEGER)
    || typeof lastValidBlockHeight !== 'string' || lastValidBlockHeight.length > 16 || !/^[1-9][0-9]*$/.test(lastValidBlockHeight)
    || BigInt(lastValidBlockHeight) > BigInt(Number.MAX_SAFE_INTEGER)
    || typeof signedTransactionHash !== 'string' || signedTransactionHash.length !== 64 || !/^[a-f0-9]+$/.test(signedTransactionHash)) throw new Error('invalid_withdrawal_evidence');
  const observations = await Promise.all(rpcs.map(async rpc => {
    if (await rpc('getGenesisHash', []) !== expectedGenesis) throw new Error('wrong_network');
    const [result, height] = await Promise.all([
      rpc('getSignatureStatuses', [[signature], { searchTransactionHistory: true }]),
      rpc('getBlockHeight', [{ commitment: 'finalized' }]),
    ]);
    if (!object(result) || !object(result.context) || !unsigned(result.context.slot)
      || !Array.isArray(result.value) || result.value.length !== 1 || !unsigned(height)) throw new Error('invalid_recovery_evidence');
    const status: unknown = result.value[0];
    if (status !== null && (!object(status) || !unsigned(status.slot) || status.slot === 0 || status.slot > result.context.slot
      || !['processed', 'confirmed', 'finalized'].includes(status.confirmationStatus as string)
      || !Object.hasOwn(status, 'err') || !(status.err === null || object(status.err) || typeof status.err === 'string')
      || !(status.confirmations === null || unsigned(status.confirmations)))) throw new Error('invalid_recovery_evidence');
    return { status: status as Record<string, unknown> | null, height };
  }));
  if (observations.some(({ status }) => status && status.err !== null)) {
    return { state: 'requires_reconciliation' as const, reason: 'chain_execution_error' as const };
  }
  if (observations.every(({ status }) => status?.confirmationStatus === 'finalized')) {
    if (observations[0].status!.slot !== observations[1].status!.slot) throw new Error('rpc_evidence_disagreement');
    const receipt = await verifyWitnessedSolanaTransfer({ rpcs, asset, expectedGenesis, signature, sender: treasury, treasury: address });
    if (receipt.amount !== amount || receipt.slot !== observations[0].status!.slot) throw new Error('withdrawal_transfer_mismatch');
    await Promise.all(rpcs.map(async rpc => {
      const wire = await rpc('getTransaction', [signature, { commitment: 'finalized', encoding: 'base64', maxSupportedTransactionVersion: 0 }]);
      if (!object(wire) || wire.slot !== receipt.slot || !object(wire.meta) || wire.meta.err !== null
        || !Array.isArray(wire.transaction) || wire.transaction.length !== 2 || wire.transaction[1] !== 'base64'
        || typeof wire.transaction[0] !== 'string') throw new Error('invalid_withdrawal_wire_evidence');
      await verifySignedSolanaWithdrawal({ signedTransaction: wire.transaction[0], signature, treasury, destination: address,
        amount, expectedWireHash: signedTransactionHash });
    }));
    return { state: 'confirmed' as const, amount: receipt.amount, slot: receipt.slot };
  }
  // A missing status can mean lag/pruning. Height is a reason to investigate,
  // never evidence that reserved funds can safely be returned or signed again.
  if (observations.every(({ height }) => BigInt(height) > BigInt(lastValidBlockHeight))) {
    return { state: 'requires_reconciliation' as const, reason: 'validity_window_elapsed' as const };
  }
  return { state: 'awaiting_finality' as const };
}
