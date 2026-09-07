import { createClient } from '@supabase/supabase-js';
const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
const [action,...args]=process.argv.slice(2);
let name,input;
if(action==='configure'){
 const [fee,reward,enabled]=args;
 if(!/^[1-9]\d{0,14}$/.test(fee||'')||!/^\d{1,15}$/.test(reward||'')||!['true','false'].includes(enabled))throw new Error('Usage: configure-play configure <entry credits> <Honey reward> <true|false>');
 name='play_configure';input={p_fee:fee,p_reward:reward,p_enabled:enabled==='true'};
}else if(action==='event'){
 const [title,fee,capacity,opens,starts,voteSeconds]=args;
 if(!title||!Number.isSafeInteger(Number(fee))||Number(fee)<1||!Number.isInteger(Number(capacity))||Number(capacity)<2||Number(capacity)>16||!Number.isFinite(Date.parse(opens))||!Number.isFinite(Date.parse(starts))||!Number.isInteger(Number(voteSeconds)))throw new Error('Usage: configure-play event <title> <fee> <capacity2–16> <opensISO> <startsISO> <voteSeconds15–300>');
 name='play_create_event';input={p_id:crypto.randomUUID(),p_title:title,p_fee:fee,p_capacity:Number(capacity),p_opens:opens,p_starts:starts,p_vote_seconds:Number(voteSeconds)};
}else throw new Error('Expected configure or event.');
const {data,error}=await db.rpc(name,input);if(error)throw new Error(`Configuration failed: ${error.code}`);console.log(data||'Play configuration saved.');
