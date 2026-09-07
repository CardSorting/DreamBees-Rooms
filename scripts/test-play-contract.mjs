import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseSnapshot, imageURL, numberLabel, secondsUntil } from '../src/components/play/contracts.ts';
const art=i=>({id:`a${i}`,url:`/art/hive/moth.png`,title:`Vision ${i}`});
const hive=()=>({kind:'hive',version:1,serverNow:'2026-09-07T12:00:00Z',viewer:{id:'u',name:'Mira',handle:'mira'},wallet:{credits:'100',honey:'0'},quote:{id:'q',amount:'40',balanceAfter:'60',expiresAt:'2026-09-07T13:00:00Z',eligible:true},styles:[],session:{id:'s',phase:'choosing',mode:'chaos',styleId:null,images:Array.from({length:8},(_,i)=>art(i)),pairs:[['a0','a1'],['a2','a3'],['a4','a5'],['a6','a7']],choices:[],currentPair:0,entryAmount:'40',title:'Elsewhere',combId:null,recoverable:false},collection:[],capabilities:{entry:true,recovery:true}});
test('boundary rejects malformed money, missing capability and impossible pair progress',()=>{
 assert.equal(parseSnapshot(hive(),'hive').session.images.length,8);
 for(const mutate of [s=>s.wallet.credits=40,s=>s.wallet.honey='-2',s=>s.capabilities.entry='yes',s=>s.session.pairs[3]=['a0','a7'],s=>s.session.currentPair=2,s=>s.session.choices=[null],s=>s.session.choices=[{pairIndex:0,imageId:'a7'}],s=>s.session.phase='complete',s=>s.session.images[0].url='javascript:alert(1)']){const s=hive();mutate(s);assert.throws(()=>parseSnapshot(s,'hive'))}
});
test('money strings retain precision and only authorized image schemes render',()=>{
 assert.equal(numberLabel('9007199254740993123'),'9,007,199,254,740,993,123');assert.equal(numberLabel(null),'Pending');
 for(const url of ['//evil.invalid/a','/\\evil.invalid/a','javascript:alert(1)','http://insecure.invalid/a','/a\nb'])assert.equal(imageURL(url),'');
 assert.equal(imageURL('/api/studio/images/abc'),'/api/studio/images/abc');assert.equal(secondsUntil('2026-09-07T12:00:00Z',Date.parse('2026-09-07T12:00:01Z')),0);
});
test('OpenAPI references resolve and every frontend command has a documented request',()=>{
 const api=JSON.parse(fs.readFileSync('docs/contracts/play-api.openapi.json','utf8'));
 const walk=value=>{if(!value||typeof value!=='object')return;if(value.$ref){let node=api;for(const part of value.$ref.slice(2).split('/'))node=node?.[part];assert.ok(node,value.$ref)}for(const child of Object.values(value))walk(child)};walk(api);
 for(const name of ['HiveEnter','HiveDreamStyle','HiveDreamChaos','HiveChoose','HiveRecover','HiveBeginChoices','BattleEnter','BattleVote','BattleRecover'])assert.ok(api.components.schemas[name]);
 assert.equal(Object.keys(api.paths).length,6);
});
