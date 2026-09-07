// Copy and verify before switching reads. Never delete source objects or records.
import {createClient} from '@supabase/supabase-js';
import {createHash} from 'node:crypto';
import {r2Client,r2Bucket,PutObjectCommand,GetObjectCommand} from './r2-client.mjs';
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
if(new URL(url).hostname!==`${process.env.STUDIO_MIGRATION_PROJECT}.supabase.co`)throw new Error('Set STUDIO_MIGRATION_PROJECT to explicitly select the source project');
const db=createClient(url,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false,autoRefreshToken:false}}),r2=r2Client();
const check=r=>{if(r.error)throw new Error(r.error.message);return r.data;};
const paths=new Set();
async function list(prefix=''){
 for(let offset=0;;offset+=1000){
  const rows=check(await db.storage.from('studio-artworks').list(prefix,{limit:1000,offset}));
  for(const row of rows){const path=prefix?`${prefix}/${row.name}`:row.name;if(!row.id)await list(path);else paths.add(path);}
  if(rows.length<1000)break;
 }
}
await list();
const referenced=new Set();
for(let offset=0;;offset+=1000){const rows=check(await db.from('studio_artworks').select('storage_path').range(offset,offset+999));for(const row of rows)referenced.add(row.storage_path);if(rows.length<1000)break;}
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
for(const path of paths){
 if(!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.png$/i.test(path))throw new Error('Unexpected source object key; manual review required');
 const blob=check(await db.storage.from('studio-artworks').download(path));
 if(blob.size>20971520)throw new Error('Source image exceeds size limit');
 const bytes=new Uint8Array(await blob.arrayBuffer()),Key=`studio-artworks/${path}`;
 try{await r2.send(new PutObjectCommand({Bucket:r2Bucket,Key,Body:bytes,ContentType:'image/png',CacheControl:'private, no-store',IfNoneMatch:'*'}));}
 catch(error){if(error.$metadata?.httpStatusCode!==412)throw error;}
 const object=await r2.send(new GetObjectCommand({Bucket:r2Bucket,Key}));
 if(object.ContentLength!==bytes.byteLength)throw new Error('R2 object length mismatch');
 if(digest(await object.Body.transformToByteArray())!==digest(bytes))throw new Error('R2 checksum mismatch');
}
for(const path of referenced){const object=await r2.send(new GetObjectCommand({Bucket:r2Bucket,Key:`studio-artworks/${path}`}));if(!object.Body)throw new Error('Referenced image missing from R2');object.Body.destroy();}
console.log(`Verified ${paths.size} copied source objects and ${referenced.size} artwork references in private R2. Source data retained.`);
