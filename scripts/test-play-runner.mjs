import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=readFileSync('workers/play-runner/index.mjs','utf8').replace("import { DurableObject } from 'cloudflare:workers';","class DurableObject { constructor(ctx,env){this.ctx=ctx;this.env=env} }");
const {PlayRunner}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
function runner(fetch){const values=new Map();let alarm=null;const storage={get:async k=>values.get(k),put:async(k,v)=>{if(typeof k==='object'){for(const [key,value] of Object.entries(k))values.set(key,value)}else values.set(k,v)},getAlarm:async()=>alarm,setAlarm:async n=>{alarm=n},deleteAlarm:async()=>{alarm=null}};return {instance:new PlayRunner({storage},{APP:{fetch},PLAY_WORKER_SECRET:'x'.repeat(64)}),storage}}
test('start persists intent without dispatch; failed alarms schedule recovery after process restart',async()=>{
 let calls=0;const r=runner(async()=>{calls++;throw new Error('network down')});await r.instance.start('scheduler');assert.equal(calls,0);assert.equal(await r.storage.get('enabled'),true);await r.instance.alarm();assert.equal(calls,1);assert.equal((await r.instance.status()).last.status,0);assert.ok((await r.storage.getAlarm())>Date.now());
 const restarted=new PlayRunner({storage:r.storage},{APP:{fetch:async()=>new Response(null,{status:200})},PLAY_WORKER_SECRET:'x'.repeat(64)});await restarted.alarm();assert.equal((await restarted.status()).last.status,200);
});
test('stopping during a generation request prevents rearming, and cron kick cannot restart it',async()=>{
 let release;const response=new Promise(resolve=>{release=resolve});const r=runner(async()=>response);await r.instance.start('images-a');const work=r.instance.alarm();await new Promise(resolve=>setTimeout(resolve,0));await r.instance.stop();release(new Response(null,{status:200}));await work;await r.instance.kick();assert.equal(await r.storage.getAlarm(),null);assert.equal((await r.instance.status()).enabled,false);
});
