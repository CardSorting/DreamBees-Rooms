// OpenNext copies every .env file into this server module. Deploy only public
// build configuration; runtime secrets belong in Cloudflare secret bindings.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
const config = JSON.parse(readFileSync('wrangler.jsonc','utf8'));
const vars = Object.fromEntries(Object.entries(config.vars || {}).filter(([key]) => key.startsWith('NEXT_PUBLIC_')));
writeFileSync('.open-next/cloudflare/next-env.mjs', ['production','development','test'].map(mode => `export const ${mode} = ${JSON.stringify(vars)};`).join('\n')+'\n');
const secrets = [];
for (const file of ['.env','.env.local','.env.production','.env.production.local','.dev.vars']) {
  if (!existsSync(file)) continue;
  for (const [key,value] of Object.entries(parseEnv(readFileSync(file,'utf8')))) {
    if (!key.startsWith('NEXT_PUBLIC_') && /KEY|TOKEN|SECRET|PASSWORD/.test(key) && value.length > 12) secrets.push(value);
  }
}
function scan(dir) {
  for (const file of readdirSync(dir, {withFileTypes:true})) {
    const path = join(dir,file.name);
    if (file.isDirectory()) scan(path);
    else if (file.isFile()) {
      const data = readFileSync(path);
      if (secrets.some(secret => data.includes(Buffer.from(secret)))) throw new Error(`Credential found in deployment output: ${path}`);
    }
  }
}
scan('.open-next');
console.log('Deployment output contains public configuration only; runtime credentials must use Worker secrets.');
