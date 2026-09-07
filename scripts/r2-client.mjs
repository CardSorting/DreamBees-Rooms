import {readFileSync} from 'node:fs';
import {S3Client} from '@aws-sdk/client-s3';
const config=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
export const r2Bucket=config.r2_buckets.find(binding=>binding.binding==='STUDIO_IMAGES').bucket_name;
export function r2Client(){
 if(!process.env.R2_ACCESS_KEY_ID||!process.env.R2_SECRET_ACCESS_KEY)throw new Error('R2 migration credentials required');
 return new S3Client({region:'auto',endpoint:`https://${config.account_id}.r2.cloudflarestorage.com`,credentials:{accessKeyId:process.env.R2_ACCESS_KEY_ID,secretAccessKey:process.env.R2_SECRET_ACCESS_KEY}});
}
export {PutObjectCommand,GetObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3';
