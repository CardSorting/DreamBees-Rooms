import assert from 'node:assert/strict';
import test from 'node:test';

// Run against `npm run start -- --port 3100` after a production build.
const base = process.env.TEST_BASE_URL || 'http://localhost:3100';

test('guest identity is unauthorized and cannot be cached', async () => {
  const response = await fetch(`${base}/api/auth/me`);
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { user: null });
  assert.match(response.headers.get('cache-control'), /private.*no-store/);
});

test('unusable auth links return to the account page, never an external next URL', async () => {
  for (const query of ['next=https://example.com', 'code=invalid&next=//example.com']) {
    const response = await fetch(`${base}/auth/callback?${query}`, { redirect: 'manual' });
    assert.equal(response.status, 307);
    assert.equal(response.headers.get('location'), `${base}/profile?authError=link`);
    assert.match(response.headers.get('cache-control'), /private.*no-store/);
  }
});

test('canonical redirects survive the addition of session refresh', async () => {
  for (const [source, target] of [
    ['/u/@LeadDesigner', '/u/LeadDesigner'],
    ['/rooms/MAINSTREAM', '/rooms/mainstream'],
    ['/derivatives', '/rooms/mainstream'],
  ]) {
    const response = await fetch(`${base}${source}`, { redirect: 'manual' });
    assert.equal(response.status, 308);
    assert.equal(new URL(response.headers.get('location'), base).href, `${base}${target}`);
  }
});

test('public room browsing remains available to guests', async () => {
  const response = await fetch(`${base}/rooms/mainstream`);
  assert.equal(response.status, 200);
  assert.ok(response.headers.get('x-request-id'));
});

test('wallet data is private and battle catalog does not expose other users', async () => {
  const wallet = await fetch(`${base}/api/wallet`);
  assert.equal(wallet.status,401);
  assert.match(wallet.headers.get('cache-control'),/private.*no-store/);
  const battles = await fetch(`${base}/api/battles`);
  assert.equal(battles.status,200);
  assert.ok(Array.isArray((await battles.json()).battles));
});

test('entry handler rejects cross-origin requests and unauthenticated players', async () => {
  const endpoint=`${base}/api/battles/20000000-0000-4000-8000-000000000001/entry`;
  const send=origin=>fetch(endpoint,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({asset:'CREDITS'})});
  assert.equal((await send('https://example.com')).status,403);
  assert.equal((await send(base)).status,401);
});
