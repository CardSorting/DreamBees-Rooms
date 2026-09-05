import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAmount } from '../src/lib/money.ts';
import { verifySolanaDeposit } from '../src/lib/solana-deposit.ts';

test('amount formatting preserves lamports and large credit integers', () => {
  assert.equal(formatAmount('1','SOL'),'0.000000001 SOL');
  assert.equal(formatAmount('1000000001','SOL_DEVNET'),'1.000000001 devnet SOL');
  assert.equal(formatAmount('9007199254740993','CREDITS'),'9,007,199,254,740,993 credits');
});
const signature='2'.repeat(88), sender='3'.repeat(44), treasury='4'.repeat(44);
const transaction = () => ({ slot:123, meta:{err:null,innerInstructions:[]}, transaction:{signatures:[signature],message:{
  accountKeys:[{pubkey:sender,signer:true}],instructions:[{programId:'11111111111111111111111111111111',parsed:{type:'transfer',info:{source:sender,destination:treasury,lamports:123}}}],
}}});
function verify(tx, genesis='test-genesis') {
  return verifySolanaDeposit({signature,sender,treasury,expectedGenesis:'test-genesis',rpc:async(method,params)=>{
    if(method==='getGenesisHash') return genesis;
    assert.equal(params[1].commitment,'finalized'); return tx;
  }});
}
test('deposit verifier requires finality and a successful native transfer',async()=>{
  assert.deepEqual(await verify(transaction()),{amount:'123',slot:123});
  await assert.rejects(verify(null),/awaiting_finality/);
  await assert.rejects(verify(transaction(),'wrong-genesis'),/wrong_network/);
  const failed=transaction(); failed.meta.err={InstructionError:[0,'failed']};
  await assert.rejects(verify(failed),/invalid_transaction/);
});
test('deposit verifier rejects wrong owners, recipients, programs and unsafe integers',async()=>{
  const recipient=transaction();recipient.transaction.message.instructions[0].parsed.info.destination=sender;
  await assert.rejects(verify(recipient),/transfer_mismatch/);
  const signer=transaction();signer.transaction.message.accountKeys[0].signer=false;
  await assert.rejects(verify(signer),/sender_not_signer/);
  const unsafe=transaction();unsafe.transaction.message.instructions[0].parsed.info.lamports=Number.MAX_SAFE_INTEGER+1;
  await assert.rejects(verify(unsafe),/transfer_mismatch/);
  const program=transaction();program.transaction.message.instructions.push({programId:'untrusted'});
  await assert.rejects(verify(program),/unsupported_transaction/);
});
