import { timingSafeEqual } from 'node:crypto';
import { runPlayWorker } from '@/services/play-worker';
export const runtime='nodejs';
export const maxDuration=300;
export async function POST(request:Request){
 const secret=process.env.PLAY_WORKER_SECRET;const value=request.headers.get('authorization')||'';const expected=`Bearer ${secret}`;
 if(!secret||secret.length<32||Buffer.byteLength(value)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(value),Buffer.from(expected)))return new Response(null,{status:403});
 try{return Response.json(await runPlayWorker(new URL(request.url).searchParams.get('generate')==='1'),{headers:{'Cache-Control':'no-store'}})}catch{return Response.json({error:'Worker temporarily unavailable.'},{status:503})}
}
