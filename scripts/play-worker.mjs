// A supervised process drives durable database jobs. Restarting it never recreates entries.
const origin=process.env.PLAY_ORIGIN;
const secret=process.env.PLAY_WORKER_SECRET;
if(!origin||!/^https:\/\//.test(origin)&&!/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(origin)||!secret||secret.length<32)throw new Error('Set PLAY_ORIGIN and a PLAY_WORKER_SECRET of at least 32 characters.');
const abort=new AbortController();for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>abort.abort());
async function loop(generate){
 while(!abort.signal.aborted){
  try{const response=await fetch(new URL(`/api/internal/play/tick${generate?'?generate=1':''}`,origin),{method:'POST',headers:{authorization:`Bearer ${secret}`},signal:AbortSignal.any([abort.signal,AbortSignal.timeout(290000)])});if(!response.ok)console.error(`Play ${generate?'generation':'scheduler'} returned ${response.status}`);await response.body?.cancel()}
  catch{if(!abort.signal.aborted)console.error('Play worker connection interrupted; durable jobs will be reconciled.')}
  await new Promise(resolve=>{const stop=()=>{clearTimeout(id);resolve()};const id=setTimeout(()=>{abort.signal.removeEventListener('abort',stop);resolve()},generate?3000:1000);abort.signal.addEventListener('abort',stop,{once:true})});
 }
}
await Promise.all([loop(false),loop(true),loop(true)]);
