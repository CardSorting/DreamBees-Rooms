import type { SolanaRpc } from '../solana-deposit.ts';

export interface QuorumConfig {
  maxSlotLag: number; // Maximum allowed slot delta between providers (e.g. 5)
  timeoutMs: number;
}

export class RpcQuorumError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'RpcQuorumError';
  }
}

export class ProviderQuorum {
  private rpcs: readonly [SolanaRpc, SolanaRpc];
  private config: QuorumConfig;

  constructor(rpcs: readonly [SolanaRpc, SolanaRpc], config?: Partial<QuorumConfig>) {
    if (rpcs.length !== 2 || rpcs[0] === rpcs[1]) {
      throw new RpcQuorumError('independent_providers_required', 'Two distinct RPC providers are required');
    }
    this.rpcs = rpcs;
    this.config = {
      maxSlotLag: config?.maxSlotLag ?? 5,
      timeoutMs: config?.timeoutMs ?? 10_000,
    };
  }

  /**
   * Verify that both providers agree on the network genesis hash
   */
  public async assertGenesis(expectedGenesis: string): Promise<void> {
    const [rpcA, rpcB] = this.rpcs;
    const [genA, genB] = await Promise.all([
      rpcA('getGenesisHash', []),
      rpcB('getGenesisHash', []),
    ]);

    if (genA !== expectedGenesis || genB !== expectedGenesis) {
      throw new RpcQuorumError('wrong_network', `Witness network mismatch. Expected ${expectedGenesis}, got ${genA} and ${genB}`);
    }
  }

  /**
   * Verify that both providers are synchronized within the allowed slot lag threshold
   */
  public async verifySlotSynchronization(): Promise<{ slotA: number; slotB: number; delta: number }> {
    const [rpcA, rpcB] = this.rpcs;
    const [slotA, slotB] = await Promise.all([
      rpcA('getSlot', [{ commitment: 'finalized' }]),
      rpcB('getSlot', [{ commitment: 'finalized' }]),
    ]);

    if (typeof slotA !== 'number' || typeof slotB !== 'number') {
      throw new RpcQuorumError('invalid_slot_response', 'Non-numeric slot response received');
    }

    const delta = Math.abs(slotA - slotB);
    if (delta > this.config.maxSlotLag) {
      throw new RpcQuorumError(
        'provider_desynchronization',
        `Provider slot lag delta ${delta} exceeds threshold ${this.config.maxSlotLag} (${slotA} vs ${slotB})`
      );
    }

    return { slotA, slotB, delta };
  }

  /**
   * Verify consensus on transaction signature finality
   */
  public async verifySignatureConsensus(signature: string): Promise<{ confirmed: boolean; slot: number }> {
    const [rpcA, rpcB] = this.rpcs;
    const [resA, resB] = await Promise.all([
      rpcA('getSignatureStatuses', [[signature], { searchTransactionHistory: true }]),
      rpcB('getSignatureStatuses', [[signature], { searchTransactionHistory: true }]),
    ]);

    const statA = (resA as any)?.value?.[0];
    const statB = (resB as any)?.value?.[0];

    // Case 1: Neither provider has witnessed the transaction yet
    if (!statA && !statB) {
      return { confirmed: false, slot: 0 };
    }

    // Case 2: One provider saw it, the other didn't (split brain / propagation lag)
    if (!statA || !statB) {
      throw new RpcQuorumError(
        'witness_disagreement',
        'One witness observed transaction status while the other has no record'
      );
    }

    // Check error states
    if (statA.err || statB.err) {
      throw new RpcQuorumError('transaction_failed_on_chain', 'Transaction resulted in an on-chain execution error');
    }

    // Both must agree on finalized commitment
    if (statA.confirmationStatus !== 'finalized' || statB.confirmationStatus !== 'finalized') {
      return { confirmed: false, slot: Math.max(statA.slot || 0, statB.slot || 0) };
    }

    const minSlot = Math.min(statA.slot, statB.slot);
    return { confirmed: true, slot: minSlot };
  }
}
