import { createHash } from 'node:crypto';
import { address, getPublicKeyFromAddress } from '@solana/addresses';
import { verifySignature } from '@solana/keys';
import { getCompiledTransactionMessageDecoder, getCompiledTransactionMessageEncoder } from '@solana/transaction-messages';
import { getSignatureFromTransaction, getTransactionDecoder, getTransactionEncoder } from '@solana/transactions';
import { isSolanaBase58 } from './solana-contract.ts';

const system = '11111111111111111111111111111111';
export const solanaPacketLimit = 1232;

export class SignedTransactionError extends Error {
  constructor(reason: string) { super(reason); }
}

// Strict outgoing profile: one treasury signer/fee payer, one native transfer,
// static accounts, recent blockhash, legacy/v0. No nonce, ALT, token, memo,
// compute-budget or additional instruction is authorized by this contract.
export async function verifySignedSolanaWithdrawal(input: {
  signedTransaction: string; signature: string; treasury: string; destination: string; amount: string;
  expectedBlockhash?: string; expectedWireHash?: string;
}) {
  function fail(reason: string): never { throw new SignedTransactionError(reason); }
  const { signedTransaction, signature, treasury, destination, amount, expectedBlockhash, expectedWireHash } = input;
  if (!isSolanaBase58(signature, 64) || !isSolanaBase58(treasury, 32) || !isSolanaBase58(destination, 32)
    || treasury === destination || treasury === system || destination === system
    || typeof amount !== 'string' || amount.length > 16 || !/^[1-9][0-9]*$/.test(amount) || BigInt(amount) > BigInt(Number.MAX_SAFE_INTEGER)
    || (expectedBlockhash !== undefined && (!isSolanaBase58(expectedBlockhash, 32) || expectedBlockhash === system))
    || (expectedWireHash !== undefined && (typeof expectedWireHash !== 'string' || expectedWireHash.length !== 64 || !/^[a-f0-9]+$/.test(expectedWireHash)))) {
    fail('invalid_withdrawal_intent');
  }
  if (typeof signedTransaction !== 'string' || signedTransaction.length === 0 || signedTransaction.length > Math.ceil(solanaPacketLimit / 3) * 4) {
    fail('invalid_transaction_encoding');
  }
  const wire = Buffer.from(signedTransaction, 'base64');
  // Buffer's base64 decoder is permissive. Round-tripping rejects whitespace,
  // missing/extra padding, URL alphabet and nonzero unused padding bits.
  if (wire.length > solanaPacketLimit || wire.toString('base64') !== signedTransaction) fail('invalid_transaction_encoding');
  const wireHash = createHash('sha256').update(wire).digest('hex');
  if (expectedWireHash !== undefined && wireHash !== expectedWireHash) fail('persisted_transaction_mismatch');
  try {
    const [transaction, wireEnd] = getTransactionDecoder().read(wire, 0);
    const [message, messageEnd] = getCompiledTransactionMessageDecoder().read(transaction.messageBytes, 0);
    if (wireEnd !== wire.length || messageEnd !== transaction.messageBytes.length
      || !Buffer.from(getTransactionEncoder().encode(transaction)).equals(wire)
      || !Buffer.from(getCompiledTransactionMessageEncoder().encode(message)).equals(Buffer.from(transaction.messageBytes))) fail('noncanonical_transaction');
    if ((message.version !== 'legacy' && message.version !== 0)
      || (message.version === 0 && (message.addressTableLookups?.length ?? 0) !== 0)
      || message.header.numSignerAccounts !== 1 || message.header.numReadonlySignerAccounts !== 0 || message.header.numReadonlyNonSignerAccounts !== 1
      || message.staticAccounts.length !== 3 || message.staticAccounts[0] !== treasury || message.staticAccounts[1] !== destination || message.staticAccounts[2] !== system
      || message.instructions.length !== 1) fail('unsupported_withdrawal_transaction');
    const instruction = message.instructions[0];
    if (instruction.programAddressIndex !== 2 || instruction.accountIndices?.length !== 2
      || instruction.accountIndices[0] !== 0 || instruction.accountIndices[1] !== 1 || instruction.data?.length !== 12) fail('withdrawal_instruction_mismatch');
    const data = Buffer.from(instruction.data);
    // SystemInstruction::Transfer: little-endian u32 discriminator + u64 lamports.
    if (data.readUInt32LE(0) !== 2 || data.readBigUInt64LE(4) !== BigInt(amount)) fail('withdrawal_instruction_mismatch');
    if (!isSolanaBase58(message.lifetimeToken, 32) || message.lifetimeToken === system
      || (expectedBlockhash !== undefined && message.lifetimeToken !== expectedBlockhash)) fail('withdrawal_blockhash_mismatch');
    const signer = address(treasury);
    const signatureBytes = transaction.signatures[signer];
    if (Object.keys(transaction.signatures).length !== 1 || !signatureBytes || getSignatureFromTransaction(transaction) !== signature) fail('withdrawal_signature_mismatch');
    if (!await verifySignature(await getPublicKeyFromAddress(signer), signatureBytes, transaction.messageBytes)) fail('invalid_withdrawal_signature');
    return { signature, blockhash: message.lifetimeToken, amount, wireHash };
  } catch (error) {
    if (error instanceof SignedTransactionError) throw error;
    // SDK errors can carry the entire signed payload. Never expose them/causes.
    throw new SignedTransactionError('invalid_withdrawal_transaction');
  }
}
