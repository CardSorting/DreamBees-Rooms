// Explicit opt-in integration probe. Creates private temporary records, never calls GALX,
// sends no email, and removes its Storage object, rows, and Auth user in finally.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
if(!process.env.STUDIO_HOSTED_TEST_PROJECT||new URL(url).hostname!==`${process.env.STUDIO_HOSTED_TEST_PROJECT}.supabase.co`)throw new Error('Set STUDIO_HOSTED_TEST_PROJECT to explicitly opt in to this project.');
const admin=createClient(url,process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const client=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const guest=createClient(url,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const check=r=>{if(r.error)throw new Error(r.error.message);return r.data;};
const suffix=randomUUID(),email=`studio-test-${suffix}@example.invalid`,password=randomUUID()+randomUUID(),requestId=randomUUID();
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
 check(await admin.storage.from('studio-artworks').upload(path,png,{contentType:'image/png'}));
 const artId=check(await admin.rpc('studio_finish_generation',{p_id:requestId,p_path:path}));
 assert.equal(typeof artId,'string');
 const signed=check(await client.storage.from('studio-artworks').createSignedUrls([path],60));assert.ok(signed[0].signedUrl);
 const cards=check(await client.from('studio_artwork_cards').select('*').eq('id',artId));assert.equal(cards.length,1);assert.equal(cards[0].like_count,0);
 assert.equal(check(await guest.from('studio_artwork_cards').select('id').eq('id',artId)).length,0);
 assert.equal(check(await guest.from('studio_room_cards').select('id').eq('id',roomId)).length,0);
 assert.equal(check(await client.from('studio_profile_cards').select('followers').eq('id',userId).single()).followers,0);
 assert.ok(Array.isArray(check(await guest.rpc('battle_catalog'))));
 assert.equal(check(await guest.from('studio_artworks').select('id').eq('id',artId)).length,0);
 assert.equal(check(await guest.from('studio_rooms').select('id').eq('id',roomId)).length,0);
 assert.equal(check(await client.from('studio_generations').select('status').eq('id',requestId).single()).status,'succeeded');
 console.log('PASS hosted Auth, profile/room CRUD, RPC object shape, idempotent reservation, server-only completion, Storage batch signing, invoker read views, live battle catalog, and anonymous privacy. No GALX call made.');
}catch(error){probeError=error;}finally{
 const errors=[];
 async function cleanup(task){try{check(await task());}catch(e){errors.push(e.message);}}
 if(path)await cleanup(()=>admin.storage.from('studio-artworks').remove([path]));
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
