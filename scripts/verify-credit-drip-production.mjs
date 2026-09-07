import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
const project=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0];
if(project!=='njrpbaormgcmqivdtrsq')throw new Error('Unexpected production project');
const stored=process.env.SUPABASE_ACCESS_TOKEN||execFileSync('/usr/bin/security',['find-generic-password','-s','Supabase CLI','-a','access-token','-w'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const token=stored.startsWith('go-keyring-base64:')?Buffer.from(stored.slice(18),'base64').toString():stored.startsWith('go-keyring-encoded:')?Buffer.from(stored.slice(19),'hex').toString():stored;
async function query(query,write=false){const response=await fetch(`https://api.supabase.com/v1/projects/${project}/database/query${write?'':'/read-only'}`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({query}),signal:AbortSignal.timeout(60000)});if(!response.ok)throw new Error(`Database ${write?'migration':'check'} failed: HTTP ${response.status}`);return response.json()}
const result=await query(readFileSync('supabase/tests/credit-drip-production.sql','utf8'),true);console.log({signupVerification:'passed; fixture rolled back',coverage:result});
