import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { getSignatureFromTransaction, getTransactionDecoder } from '@solana/transactions';
import { verifySignedSolanaWithdrawal, SignedTransactionError } from '../src/lib/solana-signed-transaction.ts';
import { signedFixture, treasury, destination, blockhash, system } from './solana-signed-fixtures.mjs';

test('standard Solana codecs and Ed25519 verify legacy and v0 native withdrawals',async()=>{
  for(const version of ['legacy',0]) {
    const input=await signedFixture({version});
    const expected={signature:input.signature,amount:'123',blockhash,wireHash:createHash('sha256').update(Buffer.from(input.signedTransaction,'base64')).digest('hex')};
    assert.deepEqual(await verifySignedSolanaWithdrawal(input),expected);
    assert.deepEqual(await verifySignedSolanaWithdrawal({...input,expectedWireHash:expected.wireHash}),expected);
  }
});
test('cryptographic verification rejects forged signatures even when their claimed IDs match',async()=>{
  const input=await signedFixture(),wire=Buffer.from(input.signedTransaction,'base64');
  wire[1]^=1;
  input.signedTransaction=wire.toString('base64');
  input.signature=getSignatureFromTransaction(getTransactionDecoder().decode(wire));
  await assert.rejects(verifySignedSolanaWithdrawal(input),{message:'invalid_withdrawal_signature'});
});
test('a changed principal cannot reuse a valid treasury signature',async()=>{
  const input=await signedFixture(),wire=Buffer.from(input.signedTransaction,'base64');
  wire.writeBigUInt64LE(124n,wire.length-8);
  await assert.rejects(verifySignedSolanaWithdrawal({...input,amount:'124',signedTransaction:wire.toString('base64')}),{message:'invalid_withdrawal_signature'});
});
test('signed bytes bind recipient, treasury, amount, blockhash and persisted digest',async()=>{
  const input=await signedFixture();
  for(const change of [{destination:treasury},{treasury:destination},{destination:system},{amount:'124'},
    {signature:'6'.repeat(88)},{expectedBlockhash:'6'.repeat(44)},{expectedWireHash:'0'.repeat(64)}]) {
    await assert.rejects(verifySignedSolanaWithdrawal({...input,...change}),SignedTransactionError);
  }
});
test('extra instructions, signers, accounts, read-only recipients and non-transfer programs are rejected',async()=>{
  for(const mutate of [
    m=>m.instructions.push(m.instructions[0]),
    m=>m.instructions[0].accountIndices.reverse(),
    m=>m.instructions[0].data.writeUInt32LE(4,0),
    m=>m.instructions[0].data.writeBigUInt64LE(0n,4),
    m=>m.instructions[0].programAddressIndex=0,
    m=>m.staticAccounts.push('6'.repeat(44)),
    m=>m.staticAccounts[1]=treasury,
    m=>m.header.numReadonlyNonSignerAccounts=2,
    m=>m.header.numReadonlySignerAccounts=1,
    m=>m.lifetimeToken=system,
  ]) {
    const input=await signedFixture({mutate});
    await assert.rejects(verifySignedSolanaWithdrawal(input),SignedTransactionError);
  }
  const lookup=await signedFixture({version:0,mutate:m=>{m.addressTableLookups=[{lookupTableAddress:'6'.repeat(44),readonlyIndexes:[0],writableIndexes:[]}];}});
  await assert.rejects(verifySignedSolanaWithdrawal(lookup),{message:'unsupported_withdrawal_transaction'});
});
test('canonical wire encoding rejects trailing signed message bytes and overlong signature counts',async()=>{
  const extra=await signedFixture({raw:bytes=>Buffer.concat([bytes,Buffer.from([0])])});
  await assert.rejects(verifySignedSolanaWithdrawal(extra),{message:'noncanonical_transaction'});
  const input=await signedFixture(),wire=Buffer.from(input.signedTransaction,'base64');
  for(const bytes of [wire.subarray(0,100),Buffer.concat([Buffer.from([0x81,0]),wire.subarray(1)]),Buffer.from([0])]) {
    await assert.rejects(verifySignedSolanaWithdrawal({...input,signedTransaction:bytes.toString('base64')}),SignedTransactionError);
  }
});
test('base64 is bounded and canonical before decoding or cryptographic work',async()=>{
  const input=await signedFixture();
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const noncanonical=input.signedTransaction.slice(0,-2)+alphabet[alphabet.indexOf(input.signedTransaction.at(-2))|1]+'=';
  for(const signedTransaction of ['',null,`${input.signedTransaction}\n`,input.signedTransaction.slice(0,-1),noncanonical,
    input.signedTransaction.replaceAll('+','-').replaceAll('/','_'),Buffer.alloc(1233).toString('base64'),'A'.repeat(100000)]) {
    // A randomly generated base64 fixture may contain no '+' or '/'.
    if(signedTransaction===input.signedTransaction) continue;
    await assert.rejects(verifySignedSolanaWithdrawal({...input,signedTransaction}),{message:'invalid_transaction_encoding'});
  }
});
test('unsafe intent integers, missing signatures and decoder errors fail with redacted errors',async()=>{
  const input=await signedFixture();
  for(const amount of ['01','123\n','9007199254740992','-1',123,null]) {
    await assert.rejects(verifySignedSolanaWithdrawal({...input,amount}),{message:'invalid_withdrawal_intent'});
  }
  const wire=Buffer.from(input.signedTransaction,'base64');wire.fill(0,1,65);
  await assert.rejects(verifySignedSolanaWithdrawal({...input,signedTransaction:wire.toString('base64'),signature:'1'.repeat(64)}),SignedTransactionError);
  const malformed=Buffer.from(input.signedTransaction,'base64');malformed[65]=0x82;
  await assert.rejects(verifySignedSolanaWithdrawal({...input,signedTransaction:malformed.toString('base64')}),error=>{
    assert.equal(error.cause,undefined);assert.ok(!error.message.includes(input.signedTransaction));
    assert.ok(error instanceof SignedTransactionError);return true;
  });
});
