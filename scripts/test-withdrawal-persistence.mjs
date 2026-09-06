import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID,createHash } from 'node:crypto';
import { persistVerifiedSolanaWithdrawal } from '../src/lib/solana-withdrawal-persistence.ts';
import { solanaGenesis } from '../src/lib/solana-contract.ts';
import { signedFixture } from './solana-signed-fixtures.mjs';

async function fixture() {
  const tx=await signedFixture(),events=[];
  const input={snapshot:{id:randomUUID(),asset:'SOL_DEVNET',address:tx.destination,amount:tx.amount,state:'queued',signature:null,last_valid_block_height:null,signed_transaction_hash:null},
    config:{asset:'SOL_DEVNET',genesis_hash:solanaGenesis.SOL_DEVNET,treasury:tx.treasury,processing_enabled:true},
    payload:{lease_token:randomUUID(),signature:tx.signature,signed_transaction:tx.signedTransaction,last_valid_block_height:'200'},
    rpcs:[0,1].map(index=>async(method,params)=>{
      events.push(`${index}:${method}`);
      if(method==='getGenesisHash') return solanaGenesis.SOL_DEVNET;
      assert.equal(method,'isBlockhashValid'); assert.deepEqual(params,[tx.expectedBlockhash,{commitment:'finalized'}]);
      return {context:{slot:123},value:true};
    }),save:async command=>events.push(command)};
  return {input,events,tx};
}
test('persistence verifies bytes and both chain witnesses before emitting a frozen, minimal save command',async()=>{
  const {input,events,tx}=await fixture();
  const result=await persistVerifiedSolanaWithdrawal(input),command=events.at(-1);
  assert.equal(events.length,5);assert.ok(Object.isFrozen(command));
  assert.deepEqual(Object.keys(command).sort(),['p_id','p_last_valid_block_height','p_signature','p_token','p_transaction']);
  assert.equal(command.p_transaction,tx.signedTransaction);assert.equal(result.signature,tx.signature);
  assert.equal(result.wireHash,createHash('sha256').update(Buffer.from(tx.signedTransaction,'base64')).digest('hex'));
});
test('untrusted payload fields, altered intent, forged signature and a paused processor never persist',async()=>{
  for(const mutate of [
    x=>x.payload.user_id=randomUUID(),x=>x.payload.amount='1',x=>x.payload.lease_token=null,
    x=>x.payload.last_valid_block_height='200\n',x=>x.payload.last_valid_block_height='9007199254740992',
    x=>x.snapshot.amount='124',x=>x.snapshot.address=x.config.treasury,x=>x.config.genesis_hash=solanaGenesis.SOL,
    x=>x.config.processing_enabled=false,x=>x.snapshot.state='cancelled',x=>x.payload.signature='6'.repeat(88),
  ]) {
    const {input,events}=await fixture();mutate(input);
    await assert.rejects(persistVerifiedSolanaWithdrawal(input));assert.ok(events.every(event=>typeof event==='string'));
  }
});
test('missing, false, malformed, failed or wrong-chain witnesses cannot fall back to one source',async()=>{
  for(const result of [null,{value:true},{context:{slot:-1},value:true},{context:{slot:123},value:false},{context:{slot:123},value:'true'}]) {
    const {input,events}=await fixture();
    input.rpcs[1]=async method=>method==='getGenesisHash'?solanaGenesis.SOL_DEVNET:result;
    await assert.rejects(persistVerifiedSolanaWithdrawal(input),/withdrawal_blockhash_not_validated/);
    assert.ok(events.every(event=>typeof event==='string'));
  }
  for(const rpc of [async()=>solanaGenesis.SOL,async()=>{throw new Error('rpc_timeout');}]) {
    const {input,events}=await fixture();input.rpcs[1]=rpc;
    await assert.rejects(persistVerifiedSolanaWithdrawal(input));assert.ok(events.every(event=>typeof event==='string'));
  }
});
test('an exact persisted retry remains valid through expiry/outage; changed bytes and expiry metadata conflict',async()=>{
  const {input,events,tx}=await fixture();
  Object.assign(input.snapshot,{state:'signed',signature:tx.signature,last_valid_block_height:'200',signed_transaction_hash:createHash('sha256').update(Buffer.from(tx.signedTransaction,'base64')).digest('hex')});
  input.config.processing_enabled=false;
  input.rpcs=[async()=>assert.fail('persisted retry must not depend on RPC'),async()=>assert.fail('persisted retry must not depend on RPC')];
  await persistVerifiedSolanaWithdrawal(input);assert.equal(events.length,1);
  input.payload.last_valid_block_height='201';
  await assert.rejects(persistVerifiedSolanaWithdrawal(input),/signed_transaction_conflict/);assert.equal(events.length,1);
  input.payload.last_valid_block_height='200';input.snapshot.signed_transaction_hash='0'.repeat(64);
  await assert.rejects(persistVerifiedSolanaWithdrawal(input),/persisted_transaction_mismatch/);assert.equal(events.length,1);
});
test('mutation during asynchronous evidence collection cannot substitute intent, payload, callback or worker token',async()=>{
  const {input,events,tx}=await fixture(),original={...input.payload};
  let release;const wait=new Promise(resolve=>release=resolve);
  input.rpcs[0]=async method=>{await wait;return method==='getGenesisHash'?solanaGenesis.SOL_DEVNET:{context:{slot:123},value:true};};
  const saving=persistVerifiedSolanaWithdrawal(input);
  input.payload.signature='6'.repeat(88);input.payload.signed_transaction='different';input.payload.lease_token=randomUUID();input.payload.last_valid_block_height='999';
  input.snapshot.amount='999';input.config.treasury=input.snapshot.address;input.save=async()=>assert.fail('save callback substituted');
  release();await saving;
  const command=events.at(-1);
  assert.equal(command.p_transaction,tx.signedTransaction);assert.equal(command.p_signature,original.signature);
  assert.equal(command.p_token,original.lease_token);assert.equal(command.p_last_valid_block_height,'200');
});
