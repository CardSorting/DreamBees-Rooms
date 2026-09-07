import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
const project=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0];
if(project!=='njrpbaormgcmqivdtrsq')throw new Error('Unexpected production project');
const stored=process.env.SUPABASE_ACCESS_TOKEN||execFileSync('/usr/bin/security',['find-generic-password','-s','Supabase CLI','-a','access-token','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const token=stored.startsWith('go-keyring-base64:')?Buffer.from(stored.slice(18),'base64').toString():stored.startsWith('go-keyring-encoded:')?Buffer.from(stored.slice(19),'hex').toString():stored;
async function query(query,write=false){const response=await fetch(`https://api.supabase.com/v1/projects/${project}/database/query${write?'':'/read-only'}`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({query}),signal:AbortSignal.timeout(60000)});if(!response.ok)throw new Error(`Database ${write?'migration':'check'} failed: HTTP ${response.status}`);return response.json()}
const before=await query("select max(version) latest,to_regclass('play.config') play_config from supabase_migrations.schema_migrations;");
const path='supabase/migrations/202609070043_play_games.sql';const sql=readFileSync(path,'utf8');
if(before[0].latest==='202609070043'&&before[0].play_config){console.log('Migration 043 is already applied.');process.exit(0)}
if(before[0].latest!=='202609070042'||before[0].play_config)throw new Error('Production migration history or schema differs from the verified baseline');
if(!process.argv.includes('--apply')){console.log({project,latest:before[0].latest,sha256:createHash('sha256').update(sql).digest('hex'),ready:true});process.exit(0)}
const delimiter='$play_activation_043$';if(sql.includes(delimiter))throw new Error('Migration delimiter conflict');
const applied=sql.replace(/commit;\s*$/,`insert into supabase_migrations.schema_migrations(version,name,statements) values('202609070043','play_games',array[${delimiter}${sql}${delimiter}]);\nnotify pgrst, 'reload schema';\ncommit;`);
await query(applied,true);
const after=await query("select max(version) latest,to_regclass('play.config') play_config,(select count(*) from play.config) configuration_rows,(select count(*) from finance.accounts where balance<0 and purpose<>'clearing') negative_user_accounts from supabase_migrations.schema_migrations;");
mkdirSync('docs/evidence',{recursive:true});writeFileSync('docs/evidence/play-activation.json',JSON.stringify({project,at:new Date().toISOString(),migration:path,sha256:createHash('sha256').update(sql).digest('hex'),before,after},null,2)+'\n');
console.log({project,...after[0]});
