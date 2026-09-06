import assert from 'node:assert/strict';
import test from 'node:test';
import { readBoundedJson } from '../src/lib/bounded-json.ts';
import { createSolanaRpc, solanaRpcBodyLimit } from '../src/lib/solana-rpc.ts';
import { requireAccount } from '../src/lib/account-session.ts';
import { readEntryAsset } from '../src/lib/entry-request.ts';

const jsonResponse = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
const headers = { 'content-type': 'application/json' };
const rpcUrl = 'https://rpc.example.invalid/private-token?api-key=secret';

test('RPC requires a read-only method and secure endpoint before fetching', async () => {
  for (const url of ['not a URL', 'http://localhost', 'https://user:secret@example.com', 'https://example.com/#secret']) {
    assert.throws(() => createSolanaRpc(url), { message: 'invalid_rpc_url' });
  }
  const rpc = createSolanaRpc(rpcUrl, async () => assert.fail('unsupported request reached fetch'));
  await assert.rejects(rpc('sendTransaction', []), { message: 'unsupported_rpc_method' });
});
test('RPC bounds a successful response and uses fresh matching IDs for concurrent calls', async () => {
  const ids = [];
  const rpc = createSolanaRpc(rpcUrl, async (url, init) => {
    assert.equal(String(url), rpcUrl);
    assert.equal(init.redirect, 'error'); assert.equal(init.cache, 'no-store');
    assert.ok(init.signal instanceof AbortSignal);
    const {id, method} = JSON.parse(init.body); ids.push(id);
    const value = JSON.stringify({jsonrpc:'2.0',id,result:method});
    return new Response(value.padEnd(solanaRpcBodyLimit), {headers});
  });
  assert.deepEqual(await Promise.all([rpc('getGenesisHash', []),rpc('getTransaction', []),rpc('getLatestBlockhash', [])]), ['getGenesisHash','getTransaction','getLatestBlockhash']);
  assert.equal(new Set(ids).size, 3);
});
test('RPC rejects mismatched, error-bearing and malformed envelopes without leaking their data', async () => {
  for (const body of [null,[],{}, {jsonrpc:'2.0',id:2,result:null}, {jsonrpc:'2.0',id:'1',result:null},
    {jsonrpc:'1.0',id:1,result:null}, {jsonrpc:'2.0',id:1,error:{message:rpcUrl}},
    {jsonrpc:'2.0',id:1,error:null,result:'untrusted'}]) {
    await assert.rejects(createSolanaRpc(rpcUrl, async () => jsonResponse(body))('getTransaction', []), {message:'rpc_request_failed'});
  }
  assert.equal(await createSolanaRpc(rpcUrl, async () => jsonResponse({jsonrpc:'2.0',id:1,result:null}))('getTransaction', []), null);
  await assert.rejects(createSolanaRpc(rpcUrl, async () => { throw new Error(rpcUrl); })('getGenesisHash', []), {message:'rpc_request_failed'});
});
test('RPC cancels oversized chunked responses despite understated Content-Length', async () => {
  let reads=0, cancelled=false;
  const body = new ReadableStream({pull(controller) { reads++; controller.enqueue(new Uint8Array(32768)); },cancel() {cancelled=true;}}, {highWaterMark:0});
  const rpc=createSolanaRpc(rpcUrl, async()=>new Response(body,{headers:{...headers,'content-length':'1'}}));
  await assert.rejects(rpc('getTransaction',[]),{message:'rpc_response_too_large'});
  assert.equal(reads,3); assert.equal(cancelled,true);
});
test('RPC rejects huge declarations and unsuccessful responses before reading their bodies', async () => {
  for (const [status,length,error] of [[200,solanaRpcBodyLimit+1,'rpc_response_too_large'],[429,1,'rpc_request_failed'],[503,1,'rpc_request_failed']]) {
    let reads=0,cancelled=false;
    const body=new ReadableStream({pull(){reads++;},cancel(){cancelled=true;}},{highWaterMark:0});
    const rpc=createSolanaRpc(rpcUrl,async()=>new Response(body,{status,headers:{...headers,'content-length':String(length)}}));
    await assert.rejects(rpc('getTransaction',[]),{message:error});
    assert.equal(reads,0); assert.equal(cancelled,true);
  }
});
test('JSON boundary rejects malformed UTF-8, misleading media types and multibyte overflow', async () => {
  for(const [body,type,limit,reason] of [[Uint8Array.from([0xff]),'application/json',512,'invalid_json'],
    ['{}','text/html',512,'media_type'], ['"'+'é'.repeat(256)+'"','application/json',512,'too_large']]) {
    await assert.rejects(readBoundedJson(new Response(body,{headers:{'content-type':type}}),limit),error=>error.reason===reason);
  }
});
test('RPC deadline remains active after headers arrive and cancels a stalled body', async t => {
  const controller=new AbortController();
  t.mock.method(AbortSignal,'timeout', ms=>{assert.equal(ms,15000);return controller.signal;});
  let cancelled=false, markReading;
  const reading=new Promise(resolve=>markReading=resolve);
  const body=new ReadableStream({pull(){markReading();},cancel(){cancelled=true;}},{highWaterMark:0});
  const rpc=createSolanaRpc(rpcUrl,async()=>new Response(body,{headers}));
  const pending=rpc('getTransaction',[]);
  await reading; controller.abort();
  await assert.rejects(pending,{message:'rpc_timeout'});
  assert.equal(cancelled,true);
});
test('entry cancellation releases a stalled reader without waiting for more bytes', async () => {
  const controller=new AbortController();
  let cancelled=false, markReading;
  const reading=new Promise(resolve=>markReading=resolve);
  const body=new ReadableStream({pull(){markReading();},cancel(){cancelled=true;}},{highWaterMark:0});
  const request=new Request('https://example.invalid/entry',{method:'POST',headers,body,signal:controller.signal,duplex:'half'});
  const pending=readEntryAsset(request);
  await reading;controller.abort();
  await assert.rejects(pending,error=>error.status===408);
  assert.equal(cancelled,true);
});
test('account failures distinguish invalid sessions from outages and throttling', async () => {
  for(const [status,expected] of [[400,401],[401,401],[403,401],[0,503],[429,503],[500,503],[503,503],[undefined,503]]) {
    const auth={getUser:async()=>({data:{user:{id:'must-not-be-accepted'}},error:{status,message:'secret'}})};
    await assert.rejects(requireAccount(auth),error=>error.status===expected && !error.message.includes('secret'));
  }
  await assert.rejects(requireAccount({getUser:async()=>{throw new Error('secret');}}),error=>error.status===503);
  await assert.rejects(requireAccount({getUser:async()=>({data:{user:null},error:null})}),error=>error.status===401);
});
test('interleaved account resolution does not share or cache identities', async () => {
  let finish;
  const first=requireAccount({getUser:()=>new Promise(resolve=>{finish=resolve;})});
  const user={id:'00000000-0000-4000-8000-000000000002'};
  assert.equal(await requireAccount({getUser:async()=>({data:{user},error:null})}),user);
  const original={id:'00000000-0000-4000-8000-000000000001'};
  finish({data:{user:original},error:null});
  assert.equal(await first,original);
});
