import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCommand } from '../src/lib/play/request.ts';
const id='43000000-0000-4000-8000-000000000001';
const base={id,expectedVersion:0,type:'enter',quoteId:id};
test('paid entry cannot supply economics, player identity or selected artwork',()=>{
 assert.equal(validateCommand(base,'hive',id).type,'enter');
 for(const p of [{...base,amount:'1'},{...base,userId:id},{...base,imageId:id},{...base,id:'wrong'},{...base,expectedVersion:-1},{...base,quoteId:null}])assert.throws(()=>validateCommand(p,'hive',id));
 assert.throws(()=>validateCommand(base,'hive','other-key'));
});
test('choice and vote inputs enforce the exact action contract',()=>{
 for(const p of [{type:'choose',sessionId:id,pairIndex:3,imageId:id},{type:'dream',sessionId:id,mode:'chaos'},{type:'dream',sessionId:id,mode:'style',styleId:'ink'}])assert.ok(validateCommand({id,expectedVersion:3,...p},'hive',id));
 for(const p of [{type:'choose',sessionId:id,pairIndex:4,imageId:id},{type:'dream',sessionId:id,mode:'chaos',styleId:'ink'},{type:'vote',eventId:id,matchId:id,side:'left',weight:100}])assert.throws(()=>validateCommand({id,expectedVersion:0,...p},p.type==='vote'?'tournament':'hive',id));
 assert.ok(validateCommand({id,expectedVersion:0,type:'vote',eventId:id,matchId:id,side:'left'},'tournament',id));
});
