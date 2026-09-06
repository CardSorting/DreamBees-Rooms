import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { isSolanaBase58, solanaGenesis, verifiedSolanaAddresses } from '../src/lib/solana-contract.ts';
import { verifySolanaDeposit, verifyWitnessedSolanaTransfer } from '../src/lib/solana-deposit.ts';
import { createSolanaWitnesses } from '../src/lib/solana-rpc.ts';
import { observeSolanaWithdrawal } from '../src/lib/solana-recovery.ts';
import { createHash } from 'node:crypto';
import { signedFixture } from './solana-signed-fixtures.mjs';

function encode(bytes) {
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let n = BigInt(`0x${bytes.toString('hex')}`), value = '';
  while (n) { value = alphabet[Number(n % 58n)] + value; n /= 58n; }
  for (const byte of bytes) { if (byte !== 0) break; value = '1' + value; }
  return value;
}
test('base58 keys and signatures enforce exact byte widths, including zero prefixes', () => {
  for (const width of [32, 64]) {
    for (let i = 0; i < 50; i++) {
      const bytes = randomBytes(width); bytes.fill(0, 0, i % width);
      assert.equal(isSolanaBase58(encode(bytes), width), true);
    }
    assert.equal(isSolanaBase58(encode(Buffer.alloc(width, 255)), width), true);
    for (const value of [null, 1, '', '0'.repeat(width), 'z'.repeat(width === 32 ? 44 : 88), '1'.repeat(width - 1), '1'.repeat(width + 1)]) {
      assert.equal(isSolanaBase58(value, width), false);
    }
    assert.equal(isSolanaBase58('1'.repeat(width), width), true);
  }
});
const signature='2'.repeat(88), sender='3'.repeat(44), treasury='4'.repeat(44);
const system='11111111111111111111111111111111';
const compute='ComputeBudget111111111111111111111111111111';
const transaction = () => ({ version:'legacy', slot:123, meta:{err:null, fee:5, innerInstructions:[], preBalances:[1000,10,1],postBalances:[872,133,1]}, transaction:{signatures:[signature],message:{
  accountKeys:[{pubkey:sender,signer:true,writable:true},{pubkey:treasury,signer:false,writable:true},{pubkey:system,signer:false,writable:false}],
  instructions:[{programId:system,parsed:{type:'transfer',info:{source:sender,destination:treasury,lamports:123}}}],
}}});
function verify(tx, overrides={}, genesis=solanaGenesis.SOL_DEVNET) {
  return verifySolanaDeposit({asset:'SOL_DEVNET',signature,sender,treasury,expectedGenesis:solanaGenesis.SOL_DEVNET,...overrides,rpc:async(method,params)=>{
    if(method==='getGenesisHash') return genesis;
    assert.equal(method,'getTransaction');
    assert.equal(params[0],signature);
    assert.deepEqual(params[1],{commitment:'finalized',encoding:'jsonParsed',maxSupportedTransactionVersion:0});
    return tx;
  }});
}
test('verified native transfer checks finality request, exact principal, version zero and compute budget', async () => {
  assert.deepEqual(await verify(transaction()),{amount:'123',slot:123});
  const tx=transaction(); tx.version=0;
  tx.transaction.message.instructions.unshift({programId:compute,accounts:[],data:'3'});
  assert.deepEqual(await verify(tx),{amount:'123',slot:123});
  await assert.rejects(verify(null),/awaiting_finality/);
  await assert.rejects(verify(transaction(),{},solanaGenesis.SOL),/wrong_network/);
  await assert.rejects(verify(transaction(),{asset:'SOL'}),/wrong_network/);
  await assert.rejects(verify(transaction(),{expectedGenesis:'arbitrary'}),/wrong_network/);
});
test('third-party fee payer is accounted separately from sender and treasury',async()=>{
  const tx=transaction();
  tx.transaction.message.accountKeys.unshift({pubkey:'5'.repeat(44),signer:true,writable:true});
  tx.transaction.signatures.push('3'.repeat(88));
  tx.meta.preBalances.unshift(100); tx.meta.postBalances.unshift(95); tx.meta.postBalances[1]+=5;
  assert.deepEqual(await verify(tx),{amount:'123',slot:123});
});
test('auth identities must belong to this account and have canonical Solana subjects',()=>{
  const id='user-one';
  const identity={provider:'web3',user_id:id,identity_data:{sub:`web3:solana:${sender}`}};
  assert.deepEqual(verifiedSolanaAddresses({id,identities:[identity,identity]}),[sender]);
  for(const change of [{user_id:'user-two'},{user_id:undefined},{provider:'email'},{identity_data:{sub:`web3:ethereum:${sender}`}},{identity_data:{sub:`web3:solana:${'z'.repeat(44)}`}},{identity_data:{sub:`web3:solana:${sender}\n`}}]) {
    assert.deepEqual(verifiedSolanaAddresses({id,identities:[{...identity,...change}]}),[]);
  }
  assert.deepEqual(verifiedSolanaAddresses({id,user_metadata:{sub:`web3:solana:${sender}`}}),[]);
});
test('deposit inputs fail before querying a network',async()=>{
  for(const change of [{sender:treasury},{sender:system},{treasury:system},{signature:'z'.repeat(88)},{sender:'z'.repeat(44)},{treasury:`${treasury}\n`}]) {
    await assert.rejects(verifySolanaDeposit({asset:'SOL_DEVNET',expectedGenesis:solanaGenesis.SOL_DEVNET,signature,sender,treasury,...change,rpc:async()=>assert.fail('invalid input reached RPC')}),/invalid_deposit/);
  }
});
const invalid = [
  ['failure', tx=>{tx.meta.err={InstructionError:[0,'failed']};},'invalid_transaction'],
  ['missing metadata', tx=>{tx.meta=null;},'invalid_transaction'],
  ['missing transaction', tx=>{tx.transaction=null;},'invalid_transaction'],
  ['missing CPI evidence', tx=>{delete tx.meta.innerInstructions;},'invalid_transaction'],
  ['CPI', tx=>{tx.meta.innerInstructions=[{index:0,instructions:[]}];},'invalid_transaction'],
  ['future version', tx=>{tx.version=1;},'invalid_transaction'],
  ['signature mismatch', tx=>{tx.transaction.signatures[0]='3'.repeat(88);},'invalid_transaction'],
  ['signatures count mismatch', tx=>{tx.transaction.signatures=[];},'invalid_transaction'],
  ['duplicate accounts', tx=>{tx.transaction.message.accountKeys.push(tx.transaction.message.accountKeys[0]);},'invalid_transaction'],
  ['missing signer', tx=>{tx.transaction.message.accountKeys[0].signer=false;},'invalid_transaction'],
  ['missing treasury', tx=>{tx.transaction.message.accountKeys[1].pubkey='5'.repeat(44);},'transfer_mismatch'],
  ['treasury read only', tx=>{tx.transaction.message.accountKeys[1].writable=false;},'transfer_mismatch'],
  ['recipient mismatch', tx=>{tx.transaction.message.instructions[0].parsed.info.destination=sender;},'transfer_mismatch'],
  ['unsafe amount', tx=>{tx.transaction.message.instructions[0].parsed.info.lamports=Number.MAX_SAFE_INTEGER+1;},'transfer_mismatch'],
  ['zero amount', tx=>{tx.transaction.message.instructions[0].parsed.info.lamports=0;},'transfer_mismatch'],
  ['missing parsed data', tx=>{delete tx.transaction.message.instructions[0].parsed;},'transfer_mismatch'],
  ['null instruction', tx=>{tx.transaction.message.instructions=[null];},'unsupported_transaction'],
  ['untrusted program', tx=>{tx.transaction.message.instructions.push({programId:'untrusted'});},'unsupported_transaction'],
  ['two transfers', tx=>{tx.transaction.message.instructions.push(tx.transaction.message.instructions[0]);},'unsupported_transaction'],
  ['unsafe balance', tx=>{tx.meta.preBalances[0]=Number.MAX_SAFE_INTEGER+1;},'invalid_balances'],
  ['missing balances', tx=>{delete tx.meta.postBalances;},'invalid_balances'],
  ['unequal balance arrays', tx=>{tx.meta.preBalances.pop();},'invalid_balances'],
  ['negative balance', tx=>{tx.meta.postBalances[2]=-1;},'invalid_balances'],
  ['missing treasury credit', tx=>{tx.meta.postBalances[1]=10;},'balance_mismatch'],
  ['incorrect fee', tx=>{tx.meta.fee++;},'balance_mismatch'],
  ['unexplained balance change', tx=>{tx.meta.postBalances[2]++;},'balance_mismatch'],
];
for (const [name,mutate,error] of invalid) test(`deposit rejects ${name}`,async()=>{
  const tx=transaction(); mutate(tx); await assert.rejects(verify(tx),{message:error});
});
test('malformed RPC payloads return controlled errors',async()=>{
  for(const tx of [undefined,[],{},'raw-transaction',123]) await assert.rejects(verify(tx),/^Error: invalid_transaction$/);
});

const transferInput={asset:'SOL_DEVNET',signature,sender,treasury,expectedGenesis:solanaGenesis.SOL_DEVNET};
const transferRpc=(tx=transaction())=>async method=>method==='getGenesisHash'?solanaGenesis.SOL_DEVNET:tx;
test('witnesses require distinct HTTPS hosts even with different paths, ports, case or trailing dots',()=>{
  for(const [first,second] of [
    ['https://rpc.test/one','https://rpc.test/two'],['https://RPC.test','https://rpc.test:444'],
    ['https://rpc.test.','https://rpc.test'],['https://rpc.test','http://witness.test'],
  ]) assert.throws(()=>createSolanaWitnesses(first,second),/independent_rpc_required|invalid_rpc_url/);
  assert.equal(createSolanaWitnesses('https://primary.test','https://witness.test').length,2);
});
test('both witnesses must verify the same finalized transfer; lag and errors never fall back',async()=>{
  assert.deepEqual(await verifyWitnessedSolanaTransfer({...transferInput,rpcs:[transferRpc(),transferRpc()]}),{amount:'123',slot:123});
  await assert.rejects(verifyWitnessedSolanaTransfer({...transferInput,rpcs:[transferRpc(),transferRpc(null)]}),/awaiting_finality/);
  await assert.rejects(verifyWitnessedSolanaTransfer({...transferInput,rpcs:[transferRpc(),async()=>{throw new Error('rpc_timeout');}]}),/rpc_timeout/);
  const same=transferRpc();
  await assert.rejects(verifyWitnessedSolanaTransfer({...transferInput,rpcs:[same,same]}),/independent_rpc_required/);
  for(const field of ['slot','amount']) {
    const tx=transaction();
    if(field==='slot') tx.slot++;
    else {tx.transaction.message.instructions[0].parsed.info.lamports++;tx.meta.postBalances[0]--;tx.meta.postBalances[1]++;}
    await assert.rejects(verifyWitnessedSolanaTransfer({...transferInput,rpcs:[transferRpc(),transferRpc(tx)]}),/rpc_evidence_disagreement/);
  }
});
const status=(confirmationStatus='finalized')=>({slot:123,confirmations:confirmationStatus==='finalized'?null:1,err:null,confirmationStatus});
const signedRecovery=await signedFixture();
const recoveryInput={asset:'SOL_DEVNET',expectedGenesis:solanaGenesis.SOL_DEVNET,signature:signedRecovery.signature,
  treasury:signedRecovery.treasury,address:signedRecovery.destination,amount:'123',lastValidBlockHeight:'200',
  signedTransactionHash:createHash('sha256').update(Buffer.from(signedRecovery.signedTransaction,'base64')).digest('hex')};
function recoveryTransaction() {
  const tx=transaction();tx.transaction.signatures=[signedRecovery.signature];
  tx.transaction.message.accountKeys[0].pubkey=signedRecovery.treasury;
  tx.transaction.message.accountKeys[1].pubkey=signedRecovery.destination;
  Object.assign(tx.transaction.message.instructions[0].parsed.info,{source:signedRecovery.treasury,destination:signedRecovery.destination});
  return tx;
}
function recoveryRpc({value=status(),height=100,tx=recoveryTransaction(),genesis=solanaGenesis.SOL_DEVNET,contextSlot=300,
  wire={slot:123,meta:{err:null},transaction:[signedRecovery.signedTransaction,'base64']}}={}) {
  return async(method,params)=>{
    if(method==='getGenesisHash')return genesis;
    if(method==='getSignatureStatuses') {
      assert.deepEqual(params,[[signedRecovery.signature],{searchTransactionHistory:true}]);
      return {context:{slot:contextSlot},value:[value]};
    }
    if(method==='getBlockHeight') {assert.deepEqual(params,[{commitment:'finalized'}]);return height;}
    assert.equal(method,'getTransaction');
    assert.deepEqual(params,[signedRecovery.signature,{commitment:'finalized',encoding:params[1].encoding,maxSupportedTransactionVersion:0}]);
    if(params[1].encoding==='base64') return wire;
    assert.equal(params[1].encoding,'jsonParsed');
    return tx;
  };
}
test('withdrawal confirmation requires two finalized receipts matching reserved principal and status slot',async()=>{
  const rpcs=[recoveryRpc(),recoveryRpc()];
  assert.deepEqual(await observeSolanaWithdrawal({...recoveryInput,rpcs}),{state:'confirmed',amount:'123',slot:123});
  await assert.rejects(observeSolanaWithdrawal({...recoveryInput,amount:'124',rpcs}),/withdrawal_transfer_mismatch/);
  await assert.rejects(observeSolanaWithdrawal({...recoveryInput,rpcs:[recoveryRpc(),recoveryRpc({value:{...status(),slot:124}})]}),/rpc_evidence_disagreement/);
  await assert.rejects(observeSolanaWithdrawal({...recoveryInput,rpcs:[recoveryRpc({value:{...status(),slot:124}}),recoveryRpc({value:{...status(),slot:124}})]}),/withdrawal_transfer_mismatch/);
});
test('missing, failed, lagging and expired chain evidence never authorizes a refund or replacement',async()=>{
  for(const value of [null,status('confirmed'),status('processed')]) {
    assert.deepEqual(await observeSolanaWithdrawal({...recoveryInput,rpcs:[recoveryRpc({value}),recoveryRpc()]}),{state:'awaiting_finality'});
  }
  for(const heights of [[200,200],[201,200]]) {
    assert.deepEqual(await observeSolanaWithdrawal({...recoveryInput,rpcs:heights.map(height=>recoveryRpc({value:null,height}))}),{state:'awaiting_finality'});
  }
  assert.deepEqual(await observeSolanaWithdrawal({...recoveryInput,rpcs:[recoveryRpc({value:null,height:201}),recoveryRpc({value:null,height:202})]}),
    {state:'requires_reconciliation',reason:'validity_window_elapsed'});
  assert.deepEqual(await observeSolanaWithdrawal({...recoveryInput,rpcs:[recoveryRpc({value:{...status(),err:{InstructionError:[0,'failed']}}}),recoveryRpc()]}),
    {state:'requires_reconciliation',reason:'chain_execution_error'});
});
test('recovery rejects malformed evidence, wrong chains and unsafe stored integers',async()=>{
  for(const evidence of [{height:1.2},{height:-1},{value:undefined,contextSlot:-1},{value:{}},{value:{...status(),err:undefined}},
    {value:{...status(),confirmationStatus:'unknown'}},{value:{...status(),slot:301}},{value:{...status(),confirmations:'many'}}]) {
    await assert.rejects(observeSolanaWithdrawal({...recoveryInput,rpcs:[recoveryRpc(),recoveryRpc(evidence)]}),/invalid_recovery_evidence/);
  }
  await assert.rejects(observeSolanaWithdrawal({...recoveryInput,rpcs:[recoveryRpc(),recoveryRpc({genesis:solanaGenesis.SOL})]}),/wrong_network/);
  for(const input of [{amount:'01'},{amount:'123\n'},{amount:'9007199254740992'},{lastValidBlockHeight:'0'},{lastValidBlockHeight:'200\n'},
    {treasury:recoveryInput.address},{address:'11111111111111111111111111111111'},{signedTransactionHash:null},{signedTransactionHash:'0'.repeat(63)}]) {
    await assert.rejects(observeSolanaWithdrawal({...recoveryInput,...input,rpcs:[async()=>assert.fail('invalid input queried RPC'),async()=>assert.fail('invalid input queried RPC')]}),/invalid_withdrawal_evidence/);
  }
});

test('recovery cannot confirm parsed RPC claims without the exact persisted, cryptographically valid wire bytes',async()=>{
  for(const wire of [null,{slot:124,meta:{err:null},transaction:[signedRecovery.signedTransaction,'base64']},
    {slot:123,meta:{err:null},transaction:['AA==','base64']},
    {slot:123,meta:{err:null},transaction:[signedRecovery.signedTransaction,'base58']},
    {slot:123,meta:{err:'failed'},transaction:[signedRecovery.signedTransaction,'base64']}]) {
    await assert.rejects(observeSolanaWithdrawal({...recoveryInput,rpcs:[recoveryRpc(),recoveryRpc({wire})]}));
  }
  await assert.rejects(observeSolanaWithdrawal({...recoveryInput,signedTransactionHash:'0'.repeat(64),rpcs:[recoveryRpc(),recoveryRpc()]}),/persisted_transaction_mismatch/);
});
