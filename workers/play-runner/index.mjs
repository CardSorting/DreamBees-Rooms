import { DurableObject } from 'cloudflare:workers';
import { timingSafeEqual } from 'node:crypto';
const lanes=['scheduler','images-a','images-b'];
export class PlayRunner extends DurableObject {
 async start(lane){
  if(!lanes.includes(lane))throw new Error('Invalid runner lane');
  await this.ctx.storage.put({enabled:true,lane});
  await this.kick();
 }
 async stop(){await this.ctx.storage.put('enabled',false);await this.ctx.storage.deleteAlarm()}
 async kick(){if(await this.ctx.storage.get('enabled')&&!await this.ctx.storage.getAlarm())await this.ctx.storage.setAlarm(Date.now()+1000)}
 async status(){return {enabled:await this.ctx.storage.get('enabled')||false,last:await this.ctx.storage.get('last')||null,next:await this.ctx.storage.getAlarm()}}
 async alarm(){
  if(!await this.ctx.storage.get('enabled'))return;
  const lane=await this.ctx.storage.get('lane');const generate=lane!=='scheduler';
  // A durable watchdog survives eviction or an interrupted request; database leases fence retries.
  await this.ctx.storage.setAlarm(Date.now()+(generate?300000:25000));
  let status=0;
  try{
   const response=await this.env.APP.fetch(`https://dreambeesai.com/api/internal/play/tick${generate?'?generate=1':''}`,{method:'POST',headers:{authorization:`Bearer ${this.env.PLAY_WORKER_SECRET}`},signal:AbortSignal.timeout(generate?280000:20000)});
   status=response.status;await response.body?.cancel();
  }catch{status=0}
  await this.ctx.storage.put('last',{at:new Date().toISOString(),status});
  if(await this.ctx.storage.get('enabled'))await this.ctx.storage.setAlarm(Date.now()+(status===200?(generate?3000:1000):10000));
  else await this.ctx.storage.deleteAlarm();
 }
}
function authorized(request,env){const expected=Buffer.from(`Bearer ${env.PLAY_WORKER_SECRET||''}`);const actual=Buffer.from(request.headers.get('authorization')||'');return !!env.PLAY_WORKER_SECRET&&env.PLAY_WORKER_SECRET.length>=32&&actual.length===expected.length&&timingSafeEqual(actual,expected)}
export default {
 async fetch(request,env){
  if(!authorized(request,env))return new Response(null,{status:403});
  const path=new URL(request.url).pathname;
  if(request.method==='POST'&&path==='/start'){await Promise.all(lanes.map(lane=>env.RUNNERS.getByName(lane).start(lane)));return Response.json({started:true})}
  if(request.method==='POST'&&path==='/stop'){await Promise.all(lanes.map(lane=>env.RUNNERS.getByName(lane).stop()));return Response.json({stopped:true})}
  if(request.method==='GET'&&path==='/status')return Response.json(Object.fromEntries(await Promise.all(lanes.map(async lane=>[lane,await env.RUNNERS.getByName(lane).status()]))),{headers:{'Cache-Control':'no-store'}});
  return new Response(null,{status:404});
 },
 async scheduled(_event,env){await Promise.all(lanes.map(lane=>env.RUNNERS.getByName(lane).kick()))}
};
