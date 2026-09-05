import { execFileSync } from 'node:child_process';

const project = 'axzraakrkwyhylkswylw';
const stored = process.env.SUPABASE_ACCESS_TOKEN || execFileSync('/usr/bin/security', [
  'find-generic-password', '-s', 'Supabase CLI', '-a', 'access-token', '-w',
], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const token = stored.startsWith('go-keyring-base64:') ? Buffer.from(stored.slice(18), 'base64').toString()
  : stored.startsWith('go-keyring-encoded:') ? Buffer.from(stored.slice(19), 'hex').toString() : stored;
const endpoint = `https://api.supabase.com/v1/projects/${project}/config/auth`;
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
async function request(method, body) {
  const response = await fetch(endpoint, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (!response.ok) throw new Error(`Supabase auth configuration: HTTP ${response.status}`);
  return response.json();
}
const before = await request('GET');
if (process.argv.includes('--apply')) {
  const redirects = new Set((before.uri_allow_list || '').split(',').filter(Boolean));
  for (const origin of ['https://dreambeesai.com', 'https://www.dreambeesai.com', 'http://localhost:3000', 'http://localhost:3100']) {
    redirects.add(`${origin}/`);
    redirects.add(`${origin}/profile`);
    redirects.add(`${origin}/profile/`);
    redirects.add(`${origin}/auth/callback`);
  }
  const changes = {
    external_web3_solana_enabled: true,
    rate_limit_web3: Math.min(before.rate_limit_web3 ?? 30, 10),
    uri_allow_list: [...redirects].join(','),
  };
  // Never enable CAPTCHA without a real secret: doing so locks out every login.
  if (process.env.TURNSTILE_SECRET) {
    changes.security_captcha_enabled = true;
    changes.security_captcha_provider = 'turnstile';
    changes.security_captcha_secret = process.env.TURNSTILE_SECRET;
  }
  await request('PATCH', changes);
}
const result = await request('GET');
console.log(JSON.stringify({
  project, solana_enabled: result.external_web3_solana_enabled,
  web3_rate_limit: result.rate_limit_web3, captcha_enabled: result.security_captcha_enabled,
  captcha_provider: result.security_captcha_provider,
  site_url: result.site_url, redirect_urls: result.uri_allow_list,
}, null, 2));
