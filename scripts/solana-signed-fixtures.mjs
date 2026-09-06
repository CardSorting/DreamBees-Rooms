// Real ephemeral Ed25519 signatures, generated only for isolated unit tests.
import { getAddressFromPublicKey } from '@solana/addresses';
import { generateKeyPair } from '@solana/keys';
import { getCompiledTransactionMessageEncoder } from '@solana/transaction-messages';
import { getBase64EncodedWireTransaction, getSignatureFromTransaction, signTransaction } from '@solana/transactions';

const signer=await generateKeyPair();
export const treasury=await getAddressFromPublicKey(signer.publicKey);
export const destination=await getAddressFromPublicKey((await generateKeyPair()).publicKey);
export const blockhash='5'.repeat(44);
export const system='11111111111111111111111111111111';
export async function signedFixture({version='legacy',mutate=()=>{},raw=bytes=>bytes}={}) {
  const data=Buffer.alloc(12);data.writeUInt32LE(2,0);data.writeBigUInt64LE(123n,4);
  const message={version,header:{numSignerAccounts:1,numReadonlySignerAccounts:0,numReadonlyNonSignerAccounts:1},
    staticAccounts:[treasury,destination,system],lifetimeToken:blockhash,
    instructions:[{programAddressIndex:2,accountIndices:[0,1],data}]};
  mutate(message);
  const messageBytes=raw(getCompiledTransactionMessageEncoder().encode(message));
  const transaction=await signTransaction([signer],{messageBytes,signatures:{[treasury]:null}});
  return {signedTransaction:getBase64EncodedWireTransaction(transaction),signature:getSignatureFromTransaction(transaction),
    treasury,destination,amount:'123',expectedBlockhash:blockhash};
}
