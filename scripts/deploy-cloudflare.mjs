// Populate the build cache through S3, then use Wrangler for the actual deploy.
// Avoids OpenNext's remote preview helper, which can stall on restricted accounts.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { r2Client, PutObjectCommand } from './r2-client.mjs';
import { getCacheAssets } from '../node_modules/@opennextjs/cloudflare/dist/cli/commands/populate-cache.js';
import { computeCacheKey } from '@opennextjs/cloudflare/overrides/internal';
import './sanitize-cloudflare-env.mjs';
const configPath=process.argv[2]||'wrangler.jsonc';
const config=JSON.parse(readFileSync(configPath,'utf8'));
const bucket=config.r2_buckets.find(binding=>binding.binding==='NEXT_INC_CACHE_R2_BUCKET').bucket_name;
const client=r2Client(),assets=getCacheAssets({outputDir:resolve('.open-next')});
for(let i=0;i<assets.length;i+=5){
 await Promise.all(assets.slice(i,i+5).map(asset=>client.send(new PutObjectCommand({Bucket:bucket,Key:computeCacheKey(asset.key,{buildId:asset.buildId,cacheType:asset.isFetch?'fetch':'cache'}),Body:readFileSync(asset.fullPath)}))));
}
console.log(`Uploaded ${assets.length} versioned cache entries.`);
const result=spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','deploy','--config',configPath],{stdio:'inherit',env:{...process.env,OPEN_NEXT_DEPLOY:'true'}});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
