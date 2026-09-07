import { spawnSync } from 'node:child_process';
if (!process.env.GALX_API_KEY && process.env.GALXAI_API_KEY) process.env.GALX_API_KEY = process.env.GALXAI_API_KEY;
const names = ['SUPABASE_SECRET_KEY', 'GALX_API_KEY', 'STUDIO_ICE_SERVERS', 'PLAY_WORKER_SECRET', 'PLAY_DIRECTION_MODEL', 'PLAY_GENERATION_ENABLED'];
const secrets = Object.fromEntries(names.filter(name => process.env[name]).map(name => [name,process.env[name]]));
if (!secrets.SUPABASE_SECRET_KEY) throw new Error('Supabase server key is required');
const result = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js','secret','bulk','--name','dreambees-rooms'], {input:JSON.stringify(secrets),stdio:['pipe','inherit','inherit'],env:process.env});
if (result.status !== 0) process.exit(result.status || 1);
console.log(`Uploaded ${Object.keys(secrets).length} allowlisted runtime secret(s). R2 and Cloudflare management credentials were not uploaded.`);
