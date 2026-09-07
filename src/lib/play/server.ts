import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { requireAccount, AccountSessionError } from '@/lib/account-session';
import { readBoundedJson, JsonBodyError } from '@/lib/bounded-json';
import { parseSnapshot, type Snapshot } from '@/components/play/contracts';
import { uuid, validateCommand } from './request';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const fail=(message:string,status:number)=>Response.json({error:{message}},{status,headers});
export async function gameRead(kind:Snapshot['kind']){
 try{const db=createClient(await cookies());
  // Invalid cookies are guests; provider failures must not masquerade as sign-out.
  try{await requireAccount(db.auth)}catch(e){if(!(e instanceof AccountSessionError)||e.status!==401)throw e}
  const {data,error}=await db.rpc('play_snapshot',{p_kind:kind});if(error)throw new Error('state_unavailable');
  return Response.json(parseSnapshot(data,kind),{headers});
 }catch{return fail('The game service is temporarily unavailable.',503)}
}
export async function gameCommand(request:Request,kind:Snapshot['kind']){
 if(request.headers.get('origin')!==new URL(request.url).origin)return fail('Request origin not allowed.',403);
 try{
  const command=validateCommand(await readBoundedJson(request,4096,request.signal),kind,request.headers.get('idempotency-key'));
  const db=createClient(await cookies());await requireAccount(db.auth);
  const {data,error}=await db.rpc('play_command',{p_kind:kind,p_command:command});
  if(error){if(error.message==='IDEMPOTENCY_CONFLICT')return fail('This request ID was already used for another action.',409);if(error.message==='RATE_LIMITED')return fail('Please wait before trying again.',429);throw new Error('command_unconfirmed')}
  parseSnapshot(data?.snapshot,kind);return Response.json(data,{headers});
 }catch(e){
  if(e instanceof AccountSessionError)return fail(e.message,e.status);
  if(e instanceof JsonBodyError||e instanceof Error&&e.message==='INVALID_COMMAND')return fail('Invalid game action.',400);
  return fail('The action could not be confirmed. Keep its receipt while we reconnect.',503);
 }
}
export async function gameReceipt(kind:Snapshot['kind'],id:string){
 if(!uuid(id))return fail('Invalid request receipt.',400);
 try{const db=createClient(await cookies());await requireAccount(db.auth);const {data,error}=await db.rpc('play_receipt',{p_kind:kind,p_id:id});if(error)throw new Error('receipt_unavailable');parseSnapshot(data?.snapshot,kind);return Response.json(data,{headers})}
 catch(e){return fail(e instanceof AccountSessionError?e.message:'The receipt is temporarily unavailable.',e instanceof AccountSessionError?e.status:503)}
}
