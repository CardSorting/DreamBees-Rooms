import {createClient} from '@supabase/supabase-js';
import {writeFileSync} from 'node:fs';
const origin='https://dreambeesai.com';
const tick=await fetch(`${origin}/api/internal/play/tick`,{method:'POST',headers:{authorization:`Bearer ${process.env.PLAY_WORKER_SECRET}`},signal:AbortSignal.timeout(25000)});
const state=await tick.json();
if(!tick.ok||state.generationReady!==false)throw new Error('Deploy the verified image-admission gate before configuring paid games');
const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false}});
const configured=await db.rpc('play_configure',{p_fee:'40',p_reward:'25',p_enabled:true});
if(configured.error)throw new Error(`Price configuration failed: ${configured.error.code}`);
const id='e8d46a21-aac4-4f2f-9048-6ecb3d600001';
const before=await fetch(`${origin}/api/play/tournaments`,{cache:'no-store'}).then(r=>r.json());
if(!Array.isArray(before.events))throw new Error('Tournament state unavailable');
if(!before.events.some(e=>e.id===id)){
 const created=await db.rpc('play_create_event',{p_id:id,p_title:'Opening Night',p_fee:'10',p_capacity:8,p_opens:new Date().toISOString(),p_starts:'2026-09-08T20:45:00Z',p_vote_seconds:45});
 if(created.error)throw new Error(`Opening event failed: ${created.error.code}`);
}
const after=await fetch(`${origin}/api/play/tournaments`,{cache:'no-store'}).then(r=>r.json());
const event=after.events?.find(e=>e.id===id);
if(event?.entryFee!=='10')throw new Error('Live entry price mismatch');
const evidence={at:new Date().toISOString(),welcome:100,dailyDrip:20,refillCap:100,hiveFee:40,honeyReward:25,hiveGenerationEnabled:false,event:{id,title:event.title,entryFee:event.entryFee,startsAt:event.startsAt,status:event.status}};
writeFileSync('docs/evidence/credit-games-launch.json',JSON.stringify(evidence,null,2)+'\n');console.log(evidence);
