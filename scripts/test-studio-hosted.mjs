// Explicit opt-in integration probe. Creates private temporary records, never calls GALX,
// sends no email, and removes its Storage object, rows, and Auth user in finally.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createClient} from '@supabase/supabase-js';
import {r2Client,r2Bucket,PutObjectCommand,DeleteObjectCommand} from './r2-client.mjs';
const r2=r2Client();
const appUrl=process.env.STUDIO_HOSTED_BASE_URL;
if(!appUrl)throw new Error('STUDIO_HOSTED_BASE_URL is required to verify the deployed R2 image route.');
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
if(!process.env.STUDIO_HOSTED_TEST_PROJECT||new URL(url).hostname!==`${process.env.STUDIO_HOSTED_TEST_PROJECT}.supabase.co`)throw new Error('Set STUDIO_HOSTED_TEST_PROJECT to explicitly opt in to this project.');
const admin=createClient(url,process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const client=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const guest=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const check=r=>{if(r.error)throw new Error(r.error.message);return r.data;};
const suffix=randomUUID(),email=`studio-test-${suffix}@example.invalid`,password=randomUUID()+randomUUID(),requestId=randomUUID();
const localR2=process.env.STUDIO_TEST_LOCAL_R2==='true';
if(localR2 && !['127.0.0.1','localhost'].includes(new URL(appUrl).hostname))throw new Error('Local R2 testing requires a local Worker URL');
function localObject(action,key,bytes){
 const result=spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','r2','object',action,`${r2Bucket}/${key}`,'--local',...(action==='put'?['--pipe','--content-type','image/png']:[])],{input:bytes,encoding:'utf8',env:process.env});
 if(result.status!==0)throw new Error(`Local R2 ${action} failed`);
}
let userId,roomId,path,probeError;
try{
 const auth=check(await admin.auth.admin.createUser({email,password,email_confirm:true}));userId=auth.user.id;
 check(await client.auth.signInWithPassword({email,password}));
 check(await client.from('studio_profiles').insert({id:userId,handle:`test_${suffix.replaceAll('-','').slice(0,20)}`,display_name:'Temporary integration verification'}));
 const room=check(await client.from('studio_rooms').insert({slug:`test-${suffix}`,title:'Temporary private verification',owner_id:userId,visibility:'private'}).select().single());roomId=room.id;
 const g=check(await client.rpc('studio_reserve_generation',{p_id:requestId,p_room:roomId,p_prompt:'Temporary storage verification; no AI call',p_parent:null}).single());
 assert.equal(g.id,requestId);assert.equal(g.user_id,userId);
 const duplicate=check(await client.rpc('studio_reserve_generation',{p_id:requestId,p_room:roomId,p_prompt:g.prompt,p_parent:null}).single());assert.equal(duplicate.id,requestId);
 const forbidden=await client.rpc('studio_finish_generation',{p_id:requestId,p_path:'forged.png'});assert.ok(forbidden.error);
 check(await admin.from('studio_generations').update({claimed_at:new Date().toISOString()}).eq('id',requestId));
 path=`${userId}/${requestId}.png`;
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
 await r2.send(new PutObjectCommand({Bucket:r2Bucket,Key:`studio-artworks/${path}`,Body:png,ContentType:'image/png',IfNoneMatch:'*'}));
 if(localR2)localObject('put',`studio-artworks/${path}`,png);
 const artId=check(await admin.rpc('studio_finish_generation',{p_id:requestId,p_path:path}));
 assert.equal(typeof artId,'string');
 const session=check(await client.auth.getSession()).session;
 const cookie=`sb-${process.env.STUDIO_HOSTED_TEST_PROJECT}-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`;
 const imageUrl=`${appUrl}/api/studio/images/${artId}`;
 const privateImage=await fetch(imageUrl,{headers:{Cookie:cookie}});assert.equal(privateImage.status,200);assert.equal(privateImage.headers.get('cache-control'),'private, no-store');assert.deepEqual(Buffer.from(await privateImage.arrayBuffer()),png);
 assert.equal((await fetch(imageUrl)).status,404);
 check(await client.from('studio_publications').insert({artwork_id:artId,user_id:userId}));
 assert.equal((await fetch(imageUrl)).status,200);
 check(await client.from('studio_publications').delete().eq('artwork_id',artId));
 assert.equal((await fetch(imageUrl)).status,404);

 const cards=check(await client.from('studio_artwork_cards').select('*').eq('id',artId));assert.equal(cards.length,1);assert.equal(cards[0].like_count,0);
 assert.equal(check(await guest.from('studio_artwork_cards').select('id').eq('id',artId)).length,0);
 assert.equal(check(await guest.from('studio_room_cards').select('id').eq('id',roomId)).length,0);
 assert.equal(check(await client.from('studio_profile_cards').select('followers').eq('id',userId).single()).followers,0);
 assert.ok(Array.isArray(check(await guest.rpc('battle_catalog'))));
 assert.equal(check(await guest.from('studio_artworks').select('id').eq('id',artId)).length,0);
 assert.equal(check(await guest.from('studio_rooms').select('id').eq('id',roomId)).length,0);
 assert.equal(check(await client.from('studio_generations').select('status').eq('id',requestId).single()).status,'succeeded');
 console.log('PASS hosted Auth, profile/room CRUD, RPC object shape, idempotent reservation, server-only completion, R2 object bytes, authenticated image streaming, publication/unpublication access, read views, live battle catalog, and anonymous privacy. No GALX call made.');
}catch(error){probeError=error;}finally{
 const errors=[];
 async function cleanup(task){try{check(await task());}catch(e){errors.push(e.message);}}
 if(path && localR2)await cleanup(async()=>{localObject('delete',`studio-artworks/${path}`);return {data:true};});
 if(path)await cleanup(async()=>{await r2.send(new DeleteObjectCommand({Bucket:r2Bucket,Key:`studio-artworks/${path}`}));return {data:true};});
 if(userId){
  await cleanup(()=>admin.from('studio_artworks').delete().eq('user_id',userId));
  await cleanup(()=>admin.from('studio_generations').delete().eq('user_id',userId));
  if(roomId)await cleanup(()=>admin.from('studio_rooms').delete().eq('id',roomId));
  await cleanup(()=>admin.from('studio_profiles').delete().eq('id',userId));
  await cleanup(()=>admin.auth.admin.deleteUser(userId));
 }
 if(errors.length)probeError=new AggregateError([probeError,...errors].filter(Boolean),'Hosted fixture cleanup requires attention');
 console.log('Removed temporary hosted verification data.');
}

if(probeError)throw probeError;
