import { address, getAddressFromPublicKey } from '@solana/addresses';
import { getCompiledTransactionMessageEncoder } from '@solana/transaction-messages';
import { getBase64EncodedWireTransaction, getSignatureFromTransaction, signTransaction } from '@solana/transactions';
import { verifySignedSolanaWithdrawal } from '../solana-signed-transaction.ts';

const SYSTEM_PROGRAM = '11111111111111111111111111111111';

export interface CompileAndSignParams {
  keyPair: CryptoKeyPair;
  destination: string;
  amountLamports: bigint;
  blockhash: string;
}

export interface SignedWithdrawalResult {
  signedTransaction: string;
  signature: string;
  treasury: string;
  destination: string;
  amount: string;
  wireHash: string;
  blockhash: string;
}

/**
 * Isolated cryptographic signer module.
 * Compiles a strict native SOL withdrawal transaction and signs it.
 * Verifies the produced wire bytes against the security contract before returning.
 */
export async function compileAndSignWithdrawal(params: CompileAndSignParams): Promise<SignedWithdrawalResult> {
  const { keyPair, destination, amountLamports, blockhash } = params;

  if (amountLamports <= 0n) {
    throw new Error('amount_must_be_positive');
  }

  const treasury = await getAddressFromPublicKey(keyPair.publicKey);

  // SystemInstruction::Transfer: u32 discriminator (2) + u64 lamports
  const data = Buffer.alloc(12);
  data.writeUInt32LE(2, 0);
  data.writeBigUInt64LE(amountLamports, 4);

  const compiledMessage = {
    version: 'legacy' as const,
    header: {
      numSignerAccounts: 1,
      numReadonlySignerAccounts: 0,
      numReadonlyNonSignerAccounts: 1,
    },
    staticAccounts: [address(treasury), address(destination), address(SYSTEM_PROGRAM)],
    lifetimeToken: blockhash,
    instructions: [
      {
        programAddressIndex: 2,
        accountIndices: [0, 1],
        data,
      },
    ],
  };

  const messageBytes = getCompiledTransactionMessageEncoder().encode(compiledMessage);
  const transaction = await signTransaction([keyPair], {
    messageBytes: messageBytes as any,
    signatures: { [treasury]: null },
  });

  const signedTransaction = getBase64EncodedWireTransaction(transaction);
  const signature = getSignatureFromTransaction(transaction);
  const amountStr = amountLamports.toString();

  // Internal self-verification: verify produced bytes pass the exact project contract
  const verified = await verifySignedSolanaWithdrawal({
    signedTransaction,
    signature,
    treasury,
    destination,
    amount: amountStr,
    expectedBlockhash: blockhash,
  });

  return {
    signedTransaction,
    signature,
    treasury,
    destination,
    amount: amountStr,
    wireHash: verified.wireHash,
    blockhash,
  };
}
