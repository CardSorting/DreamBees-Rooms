import { createAdminClient } from '@/utils/supabase/admin';
import { createGatewayClient, generateGatewayImage } from '@/lib/studio/gateway';
import { pngBytes, downloadWorkerImage } from '@/lib/studio/image-download';
import { putStudioImage, studioImageBucket, studioImageKey } from '@/lib/studio/r2';
type Job={id:string;sessionId:string;accountId:string;slot:number;mode:'style'|'chaos';direction:string|null;token:string};
const subjects=['an impossible inhabited landscape','a solitary living creature','an intimate still life','a passage through architecture','an abstract rhythm of forms','an encounter between two objects','a botanical world','a scene of motion and transformation'];
/** One durable claim per invocation. No automatic retries after an ambiguous provider call. */
export async function runPlayWorker(generate:boolean){
 const db=createAdminClient();const rpc=async(name:string,args:Record<string,unknown>={})=>{const {data,error}=await db.rpc(name,args);if(error)throw new Error(`Play worker ${name} failed`);return data};
 let ready=process.env.PLAY_GENERATION_ENABLED==='true'&&!!process.env.GALX_API_KEY&&!!process.env.PLAY_DIRECTION_MODEL;
 try{studioImageBucket()}catch{ready=false}
 await rpc('play_tick');
 await rpc('play_worker_heartbeat',{p_generation_ready:ready});
 if(!generate||!ready)return {ticked:true,generationReady:ready};
 if(!process.env.GALX_API_KEY)throw new Error('Image provider is not configured');
 const bucket=studioImageBucket();
 const unknown=await rpc('play_unknown_images') as {id:string;path:string}[];
 for(const image of unknown.slice(0,16))if(await bucket.head(studioImageKey(image.path)))await rpc('play_reconcile_image',{p_id:image.id,p_path:image.path});
 const job=await rpc('play_claim_image') as Job|null;if(!job)return {ticked:true,generated:false};
 let dispatched=false;
 const step=(p_step:string,p_value:string|null=null)=>rpc('play_image_step',{p_id:job.id,p_token:job.token,p_step,p_value});
 try{
  const client=createGatewayClient(process.env.GALX_API_KEY);
  let direction=job.direction;
  if(!direction){
   const model=process.env.PLAY_DIRECTION_MODEL;
   if(!model)throw new Error('Chaos direction model is not configured');
   await step('dispatch','Chaos visual direction');dispatched=true;
   const stream=await client.chat.completions.create({model,stream:true,messages:[{role:'system',content:'Invent one coherent and unexpected art direction for eight artworks in an art discovery game. Combine unusual material, spatial, and image-making ideas. Do not merely name or randomly select an established style. Return only a concrete visual instruction of 60–180 words. No reasoning, personality assessment, UI, lettering, or technical model terminology.'},{role:'user',content:'A new dream. Give this visit a distinct visual world.'}]});
   direction='';
   for await (const chunk of stream) { direction+=chunk.choices[0]?.delta.content||''; if(direction.length>4000) throw new Error('Direction too long'); }
   direction=direction.trim();
   if(direction.length<20||direction.length>4000)throw new Error('Direction was not usable');
   await step('direction',direction);
   return {ticked:true,generated:false,prepared:true};
  }
  const prompt=`Create one original artwork, without text or borders. Shared art territory: ${direction}. Explore ${subjects[job.slot]}. This is vision ${job.slot+1} of eight: choose a distinctive composition, scale, camera distance and treatment so it differs meaningfully from the other subjects. Make the image visually rich enough to invite an instinctive choice. Do not show a grid, collage of alternatives, interface, or label.`;
  await step('dispatch',prompt);dispatched=true;
  const output=await generateGatewayImage(client,prompt);const result=output.data?.[0];let bytes:Buffer;
  if(result?.b64_json){if(result.b64_json.length>28000000)throw new Error('Image too large');bytes=Buffer.from(result.b64_json,'base64')}
  else if(result?.url)bytes=await downloadWorkerImage(result.url);else throw new Error('No image returned');
  pngBytes(bytes);const path=`${job.accountId}/${job.id}.png`;await putStudioImage(path,bytes);await step('ready',path);await rpc('play_tick');
  return {ticked:true,generated:true};
 }catch{
  // A late worker cannot overwrite a newer lease. Its durable state is reconciled by the next tick.
  await step(dispatched?'unknown':'failed',dispatched?'Generation outcome needs reconciliation.':'Generation could not start. Retry this visit.').catch(()=>{});
  await rpc('play_tick');return {ticked:true,generated:false,recovery:true};
 }
}
