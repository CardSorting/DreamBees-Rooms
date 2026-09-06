import assert from 'node:assert/strict';
import { ProviderQuorum, RpcQuorumError } from '../../src/lib/rpc/provider-quorum.ts';

// Live Recovery Drill 2: RPC Network Partition & Witness Disagreement
// Verifies that provider desynchronization, network partitions, and split-brain
// witnesses fail closed and never authorize financial confirmation.
async function runRpcPartitionDrill() {
  console.log('--- STARTING DRILL 2: RPC PARTITION & SPLIT-BRAIN ---');

  const expectedGenesis = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'; // Devnet genesis

  // Scenario A: Split-Brain confirmation (RPC 1 claims confirmed, RPC 2 has no record)
  const fakeRpc1 = async (method) => {
    if (method === 'getGenesisHash') return expectedGenesis;
    if (method === 'getSlot') return 1000;
    if (method === 'getSignatureStatuses') return { value: [{ confirmationStatus: 'finalized', slot: 1000 }] };
    return null;
  };

  const fakeRpc2 = async (method) => {
    if (method === 'getGenesisHash') return expectedGenesis;
    if (method === 'getSlot') return 1000;
    if (method === 'getSignatureStatuses') return { value: [null] }; // No record on witness 2!
    return null;
  };

  const splitBrainQuorum = new ProviderQuorum([fakeRpc1, fakeRpc2]);

  await assert.rejects(
    () => splitBrainQuorum.verifySignatureConsensus('sig123'),
    (err) => err instanceof RpcQuorumError && err.code === 'witness_disagreement',
    'Quorum must reject one-sided confirmation'
  );
  console.log('✔ Verified: Split-brain status rejected with witness_disagreement.');

  // Scenario B: Provider desynchronization (slot delta > maxSlotLag)
  const laggyRpc2 = async (method) => {
    if (method === 'getSlot') return 980; // 20 slots behind!
    return null;
  };

  const desyncQuorum = new ProviderQuorum([fakeRpc1, laggyRpc2], { maxSlotLag: 5 });

  await assert.rejects(
    () => desyncQuorum.verifySlotSynchronization(),
    (err) => err instanceof RpcQuorumError && err.code === 'provider_desynchronization',
    'Quorum must reject desynchronized providers'
  );
  console.log('✔ Verified: Provider slot lag > 5 slots rejected with provider_desynchronization.');

  // Scenario C: Network mismatch
  const wrongNetRpc = async (method) => {
    if (method === 'getGenesisHash') return 'WrongGenesisHash11111111111111111111111111';
    return null;
  };

  const wrongNetQuorum = new ProviderQuorum([fakeRpc1, wrongNetRpc]);
  await assert.rejects(
    () => wrongNetQuorum.assertGenesis(expectedGenesis),
    (err) => err instanceof RpcQuorumError && err.code === 'wrong_network'
  );
  console.log('✔ Verified: Mismatched genesis rejected with wrong_network.');

  console.log('✔ DRILL 2 PASSED: System fails closed on witness disagreement and partitions.\n');
}

runRpcPartitionDrill().catch(err => {
  console.error('DRILL 2 FAILED:', err);
  process.exit(1);
});
