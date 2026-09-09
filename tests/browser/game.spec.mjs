import { test, expect } from '@playwright/test';
import { walletFixture, accountA } from '../../scripts/wallet-fixture.mjs';

// Synthetic records exercise the existing HTTP contracts. No real generation,
// email, membership, publication or credit-spending requests leave this test.
const uid = accountA;
const roomId = '38000000-0000-4000-8000-000000000003';
const artId = '38000000-0000-4000-8000-000000000004';
const battleId = '48000000-0000-4000-8000-000000000003';
const creator = { id: uid, handle: 'test_creator', display_name: 'Test Creator', followers: 0, following: 0 };
const room = { id: roomId, slug: 'mainstream', title: 'Community stream', visibility: 'public', member_count: 2, owner_id: null, archived: false, description: 'A shared space for your next idea.', style_prompt: 'Expressive color and soft, dreamlike light.' };
const picture = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="#d5dff3"/><circle cx="400" cy="420" r="300" fill="#d78353"/><path d="M0 850 440 320 1024 960V1024H0" fill="#283e79"/><circle cx="750" cy="200" r="95" fill="#fff0a8"/></svg>')}`;
function artwork(prompt = 'An imagined garden in blue and orange') { return { id: artId, user_id: uid, room_id: roomId, creator, prompt, image_url: picture, created_at: '2026-09-07T12:00:00Z', bookmarked: false, liked: false, like_count: 0, publication: null }; }
function battle() { return { id: battleId, title: 'Test battle', slug: 'test-battle', state: 'open', capacity: 8, entrants: 2, opens_at: new Date(Date.now() - 3600000).toISOString(), closes_at: new Date(Date.now() + 3600000).toISOString(), entered_asset: null, pools: [{ asset: 'CREDITS', entry_amount: '25', fee_bps: 0, prize_bps: [7000, 3000], pool: '50', bonus: '0', enabled: true }] }; }
async function setup(page, overrides = {}) {
  const state = { user: { id: uid, email: 'test@example.invalid' }, profiles: [creator], rooms: [room], members: [{ user_id: uid, room_id: roomId }], arts: [], jobs: [], messages: [], roomBookmarks: [], battles: [], wallet: { ...walletFixture(), entries: [], activity: [] }, failSave: false, failMessage: false, failMessagesGet: false, failGeneration: false, failBalance: false, failBattles: false, calls: [], ...overrides };
  state.wallet.balances.find(b => b.asset === 'CREDITS').available = overrides.credits || '100';
  await page.route('**/*', route => new URL(route.request().url()).origin === 'http://127.0.0.1:3177' ? route.continue() : route.abort());
  await page.route('**/api/auth/me', route => route.fulfill({ status: state.user ? 200 : 401, json: { user: state.user } }));
  await page.route('**/api/credits', route => state.failBalance ? route.fulfill({ status: 503, json: { error: 'Balance unavailable' } }) : route.fulfill({ json: { ...state.wallet, accountId: state.user?.id, walletId: accountA, honey: '25', drip: { amount: 20, cap: 100, welcome: 100, nextAt: '2027-01-01T00:00:00Z', verified: true } } }));
  await page.route('**/api/battles', route => state.failBattles ? route.fulfill({ status: 503, json: { error: 'Battle service unavailable' } }) : route.fulfill({ json: { battles: state.battles } }));
  await page.route('**/api/battles/*/entry', async route => {
    state.calls.push({ resource: 'entry', body: route.request().postDataJSON() });
    if (overrides.holdEntry) await overrides.holdEntry;
    if (overrides.rejectEntry) return route.fulfill({ status: 409, json: { error: 'This battle is full.' } });
    state.battles[0].entered_asset = 'CREDITS';
    state.wallet.balances.find(b => b.asset === 'CREDITS').available = '75';
    return route.fulfill({ json: { entryId: '58000000-0000-4000-8000-000000000003' } });
  });
  await page.route('**/api/studio/**', async route => {
    const url = new URL(route.request().url());
    const resource = url.pathname.split('/').pop(), method = route.request().method();
    const input = method === 'GET' ? null : route.request().postDataJSON();
    if (method !== 'GET') state.calls.push({ resource, method, body: input });
    if (resource === 'generate') {
      if (state.failGeneration) return route.fulfill({ status: 503, json: { error: 'Generation could not be confirmed. Contact support before retrying.' } });
      state.jobs = [{ ...input, user_id: uid, created_at: new Date().toISOString(), status: 'running', claimed_at: null }];
      if (overrides.holdGeneration) await overrides.holdGeneration;
      return route.fulfill({ status: 202, json: { data: state.jobs[0] } });
    }
    if (resource === 'profiles' && method === 'POST') { state.profiles = [{ ...creator, ...input }]; return route.fulfill({ status: 201, json: { data: state.profiles[0] } }); }
    if (resource === 'profiles' && method === 'GET' && url.searchParams.get('id') === uid && state.failCreatorLookup) return route.fulfill({ status: 503, json: { error: 'Creator lookup unavailable' } });
    if (resource === 'members' && method === 'POST') { state.members = [{ room_id: input.room_id, user_id: uid }]; return route.fulfill({ status: 201, json: { data: state.members[0] } }); }
    if (resource === 'artwork_bookmarks' && method !== 'GET') {
      if (state.failSave) return route.fulfill({ status: 503, json: { error: 'Save could not be completed.' } });
      state.arts.find(a => a.id === input.artwork_id).bookmarked = method === 'POST';
      return route.fulfill({ json: { data: true } });
    }
    if (resource === 'room_bookmarks' && method !== 'GET') { state.roomBookmarks = method === 'POST' ? [{ room_id: input.room_id, user_id: uid }] : []; return route.fulfill({ json: { data: true } }); }
    if (resource === 'publications' && method !== 'GET') { state.arts[0].publication = method === 'POST' ? { category: input.category, note: input.note } : null; return route.fulfill({ json: { data: true } }); }
    if (resource === 'messages' && method === 'GET' && state.failMessagesGet) return route.fulfill({ status: 503, json: { error: 'Conversation service unavailable' } });
    if (resource === 'messages' && method === 'POST') {
      if (state.failMessage) return route.fulfill({ status: 503, json: { error: 'Message could not be sent.' } });
      state.messages.push({ id: 'message-1', ...input, user_id: uid, creator, created_at: new Date().toISOString() }); return route.fulfill({ status: 201, json: { data: state.messages.at(-1) } });
    }
    let rows = resource === 'rooms' ? state.rooms : resource === 'profiles' ? state.profiles : resource === 'members' ? state.members : resource === 'generations' ? state.jobs : resource === 'artworks' ? state.arts : resource === 'messages' ? [...state.messages].reverse() : resource === 'room_bookmarks' ? state.roomBookmarks : [];
    for (const key of ['id', 'slug', 'user_id', 'room_id', 'generation_id', 'handle']) if (url.searchParams.has(key)) rows = rows.filter(row => row[key] === url.searchParams.get(key));
    if (url.searchParams.has('saved')) rows = rows.filter(row => row.bookmarked);
    if (url.searchParams.has('published')) rows = rows.filter(row => row.publication);
    if (url.searchParams.get('q')) rows = rows.filter(row => row.prompt?.toLowerCase().includes(url.searchParams.get('q').toLowerCase()));
    const offset = Number(url.searchParams.get('offset') || 0);
    return route.fulfill({ json: { data: rows.slice(offset, offset + 50) } });
  });
  return state;
}
test('creator setup returns to the originating room, joins, and retains its draft', async ({ page }) => {
  const state = await setup(page, { profiles: [], members: [] });
  await page.goto('/rooms/mainstream');
  await page.getByLabel('Describe your image').fill('My draft survives creator setup');
  await page.getByRole('link', { name: 'Set up creator profile', exact: true }).click();
  await expect(page).toHaveURL(/\/u\/me\?returnTo=/);
  await page.getByLabel('Handle', { exact: false }).fill('new_creator');
  await page.getByLabel('Display name').fill('New Creator');
  await page.getByRole('button', { name: 'Save profile and continue' }).click();
  await expect(page).toHaveURL(/\/rooms\/mainstream$/);
  await expect(page.getByLabel('Describe your image')).toHaveValue('My draft survives creator setup');
  await expect(page.getByRole('button', { name: 'Generate image', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Join room', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Generate image', exact: true })).toBeEnabled();
  expect(state.calls.filter(c => c.resource === 'profiles')).toHaveLength(1);
  expect(state.calls.filter(c => c.resource === 'members')).toHaveLength(1);
});
test('accepted generation stays pending, survives navigation and refresh, and reveals the real result', async ({ page }) => {
  const state = await setup(page);
  await page.goto('/rooms/mainstream');
  await page.getByLabel('Describe your image').fill('An imagined garden in blue and orange');
  await page.getByRole('button', { name: 'Generate image', exact: true }).click();
  await expect(page.getByText('Request accepted', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Image ready', { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Conversation', exact: true }).click();
  await page.getByLabel('Message', { exact: true }).fill('A conversation draft');
  await page.getByRole('link', { name: 'Gallery', exact: true }).click();
  await expect(page).toHaveURL(/\/rooms\/mainstream$/);
  await expect(page.getByLabel('Describe your image')).toBeVisible();
  await expect(page.getByLabel('Describe your image')).toHaveValue('An imagined garden in blue and orange');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Generation in progress' })).toBeDisabled();
  await page.getByRole('link', { name: 'My studio', exact: true }).click();
  await expect(page).toHaveURL(/\/u\/me$/);
  await expect(page.getByRole('heading', { name: 'My studio', exact: true })).toBeVisible();
  await expect(page.getByRole('article').getByText('Request accepted', { exact: true })).toBeVisible();
  state.jobs[0].status = 'succeeded';
  state.arts = [{ ...artwork(), generation_id: state.jobs[0].id }];
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByText('Image ready', { exact: true })).toBeVisible();
  await page.locator('.generation-panel').getByRole('link', { name: 'Inspect image' }).click();
  await expect(page).toHaveURL(new RegExp(`/art/${artId}$`));
  await expect(page.getByText('Not published to the community', { exact: true })).toBeVisible();
  await page.getByText('Publish to community', { exact: true }).click();
  await page.getByRole('button', { name: 'Publish publicly' }).click();
  await expect(page.getByRole('button', { name: 'Unpublish', exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Unpublish', exact: true }).click();
  expect(state.arts[0].publication).not.toBeNull();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Unpublish', exact: true }).click();
  await expect(page.getByText('Not published to the community', { exact: true })).toBeVisible();
  expect(state.calls.filter(c => c.resource === 'generate')).toHaveLength(1);
  expect(state.calls.find(c => c.resource === 'generate').body).toMatchObject({ room_id: roomId, parent_id: null });
});
test('repeated clicks send one generation and ambiguous failure preserves the request and prompt', async ({ page }) => {
  let release;
  const holdGeneration = new Promise(resolve => { release = resolve; });
  const state = await setup(page, { holdGeneration });
  await page.goto('/rooms/mainstream');
  await page.getByLabel('Describe your image').fill('Never silently retry this image');
  await page.getByRole('button', { name: 'Generate image', exact: true }).evaluate(button => { button.click(); button.click(); });
  await expect.poll(() => state.calls.filter(c => c.resource === 'generate').length).toBe(1);
  release();
  state.jobs[0].status = 'unknown'; state.jobs[0].error = 'Provider outcome unconfirmed';
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByText('Outcome unconfirmed', { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Describe your image')).toHaveValue('Never silently retry this image');
  await expect(page.getByRole('button', { name: 'Generate image', exact: true })).toBeDisabled();
  expect(state.calls.filter(c => c.resource === 'generate')).toHaveLength(1);
});
test('failed saves and messages retain their real state and recover', async ({ page }) => {
  const state = await setup(page, { arts: [artwork()], failSave: true, failMessage: true });
  await page.goto('/rooms/mainstream');
  await page.locator('.studio-gallery').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('main').getByRole('alert')).toContainText('Save could not be completed');
  await expect(page.locator('.studio-gallery').getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  state.failSave = false;
  await page.locator('.studio-gallery').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.studio-gallery').getByRole('button', { name: 'Unsave', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Save room', exact: true }).click();
  await page.getByRole('link', { name: 'Saved', exact: true }).click();
  await expect(page).toHaveURL(/\/watchlist$/);
  await expect(page.locator('.saved-rooms')).toContainText('Community stream');
  await expect(page.locator('.studio-gallery')).toContainText(artwork().prompt);
  await page.reload();
  await expect(page.locator('.studio-gallery').getByRole('button', { name: 'Unsave', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Rooms', exact: true }).click();
  await page.getByRole('link', { name: 'Conversation', exact: true }).click();
  await page.getByLabel('Message', { exact: true }).fill('Keep this unsent thought');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.locator('main').getByRole('alert')).toContainText('Message could not be sent');
  await expect(page.getByLabel('Message', { exact: true })).toHaveValue('Keep this unsent thought');
  state.failMessage = false;
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.locator('.conversation-message')).toContainText('Keep this unsent thought');
  await expect(page.getByLabel('Message', { exact: true })).toBeEmpty();
});
test('conversation failure leaves gallery and creation usable', async ({ page }) => {
  await setup(page, { failMessagesGet: true });
  await page.goto('/rooms/mainstream?section=conversation');
  await expect(page.locator('.conversation-section').getByRole('alert')).toContainText('Conversation is unavailable');
  await expect(page.getByText('No messages yet.', { exact: false })).toHaveCount(0);
  await page.getByRole('link', { name: 'Gallery', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Generate image', exact: true })).toBeEnabled();
});
test('search, pagination, section state and browser back keep the URL and draft aligned', async ({ page }) => {
  const arts = Array.from({ length: 51 }, (_, i) => ({ ...artwork(`Garden ${i}`), id: `art-${i}` }));
  await setup(page, { arts });
  await page.goto('/rooms/mainstream?keep=1');
  await page.getByLabel('Describe your image').fill('Preserved idea');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page).toHaveURL(/keep=1&offset=50/);
  await expect(page.locator('.studio-gallery .artwork-card')).toHaveCount(1);
  await page.getByRole('link', { name: 'Conversation', exact: true }).click();
  await page.goBack();
  await expect(page.getByLabel('Describe your image')).toHaveValue('Preserved idea');
  await page.getByLabel('Search prompts').fill('Garden 42');
  await expect(page).toHaveURL(/q=Garden\+42/);
  await expect(page.locator('.studio-gallery')).toContainText('Garden 42');
  await page.reload();
  await expect(page.getByLabel('Search prompts')).toHaveValue('Garden 42');
  await expect(page.getByLabel('Describe your image')).toHaveValue('Preserved idea');
});
test('battle entry confirms one actual debit and refreshes participation and balance', async ({ page }) => {
  let release;
  const holdEntry = new Promise(resolve => { release = resolve; });
  const state = await setup(page, { battles: [battle()], holdEntry });
  await page.goto(`/tournament?battle=${battleId}`);
  await expect(page.getByText('No artwork or image prompt', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pay 25 credits and enter', exact: true })).toBeDisabled();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Pay 25 credits and enter', exact: true }).evaluate(button => { button.click(); button.click(); });
  await expect(page.getByRole('button', { name: 'Confirming entry…', exact: true })).toBeDisabled();
  await expect(page.locator('.entry-confirmed')).toHaveCount(0);
  release();
  await expect(page.locator('.entry-confirmed')).toContainText('Entry confirmed');
  await expect(page.locator('.credit-display')).toContainText('75 credits');
  await expect(page.locator('.your-battles')).toContainText('Test battle');
  expect(state.calls.filter(c => c.resource === 'entry')).toHaveLength(1);
  expect(state.calls.find(c => c.resource === 'entry').body).toEqual({ asset: 'CREDITS' });
  await page.reload();
  await expect(page.locator('.entry-confirmed')).toBeVisible();
  state.battles = [];
  await page.getByRole('button', { name: 'Refresh pools' }).click();
  await expect(page.locator('.your-battles')).toContainText('current outcome is unavailable');
  await expect(page.getByText('Entry refunded', { exact: true })).toHaveCount(0);
});
test('battle rejection, insufficient credits, locked phases and service errors remain distinct', async ({ page }) => {
  const state = await setup(page, { battles: [battle()], credits: '5', rejectEntry: true });
  await page.goto(`/tournament?battle=${battleId}`);
  await expect(page.getByText('Insufficient credits.', { exact: false })).toBeVisible();
  await page.getByRole('checkbox').check();
  await expect(page.getByRole('button', { name: 'Pay 25 credits and enter', exact: true })).toBeDisabled();
  state.wallet.balances.find(b => b.asset === 'CREDITS').available = '100';
  await page.getByRole('button', { name: 'Refresh pools' }).click();
  await page.getByRole('button', { name: 'Pay 25 credits and enter', exact: true }).click();
  await expect(page.locator('main').getByRole('alert')).toContainText('This battle is full.');
  await expect(page.locator('.entry-confirmed')).toHaveCount(0);
  state.battles[0].state = 'locked';
  await page.getByRole('button', { name: 'Refresh pools' }).click();
  await expect(page.locator('.battle-state')).toHaveText('Entries locked');
  state.failBattles = true;
  await page.getByRole('button', { name: 'Refresh pools' }).click();
  await expect(page.getByText('Battle pools couldn’t load.', { exact: true })).toBeVisible();
  await expect(page.getByText('No battles are available yet.', { exact: false })).toHaveCount(0);
});
test('a failed balance is never presented as zero', async ({ page }) => {
  await setup(page, { failBalance: true });
  await page.goto('/profile');
  await expect(page.locator('.credit-display')).toContainText('Credits unavailable');
  await expect(page.locator('.credit-detail')).toContainText('Your balance could not be confirmed');
  await expect(page.getByText('0 credits', { exact: true })).toHaveCount(0);
});
test('failed generation and unavailable artwork expose honest recovery states', async ({ page }) => {
  const state = await setup(page, { jobs: [{ id: '68000000-0000-4000-8000-000000000003', user_id: uid, room_id: roomId, prompt: 'A failed request', status: 'failed', error: 'The provider rejected this request.', created_at: new Date().toISOString() }], arts: [{ ...artwork(), image_url: '/unavailable-test-image.png' }] });
  await page.route('**/unavailable-test-image.png', route => route.fulfill({ status: 403, body: '' }));
  await page.goto('/rooms/mainstream');
  await expect(page.getByText('Generation failed', { exact: true }).first()).toBeVisible();
  await expect(page.locator('.artwork-card')).toContainText('Image unavailable');
  expect(state.calls.filter(c => c.resource === 'generate')).toHaveLength(0);
});
test('confirmed receipts, rather than disappearance from the catalog, provide battle outcomes', async ({ page }) => {
  const wallet = walletFixture();
  wallet.entries = wallet.entries.filter(entry => entry.asset === 'CREDITS');
  await setup(page, { wallet });
  await page.goto('/tournament');
  await expect(page.getByRole('heading', { name: 'Your participation' })).toBeVisible();
  await expect(page.locator('.entry-outcome').first()).toContainText(wallet.entries[0].title);
  await expect(page.locator('.entry-outcome').first()).toContainText('Net credit effect');
});
test('sign-out clears personal generation and saved state while allowing public browsing', async ({ page }) => {
  const state = await setup(page, { jobs: [{ id: '68000000-0000-4000-8000-000000000003', user_id: uid, room_id: roomId, prompt: 'Private request text', status: 'running', claimed_at: new Date().toISOString(), created_at: new Date().toISOString() }] });
  await page.goto('/u/me');
  await expect(page.getByText('Private request text', { exact: true })).toBeVisible();
  state.user = null; state.profiles = []; state.jobs = [];
  await page.evaluate(() => { const channel = new BroadcastChannel('sb-wallet-fixture-auth-token'); channel.postMessage({ event: 'SIGNED_OUT', session: null }); channel.close(); });
  await expect(page.getByText('Private request text', { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Rooms', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Community stream' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Generate image', exact: true })).toBeDisabled();
});
test('signed-out participation keeps its destination through the existing account screen', async ({ page }) => {
  await setup(page, { user: null, profiles: [], members: [] });
  await page.goto('/rooms/mainstream?section=conversation');
  await page.getByRole('link', { name: 'Sign in to participate' }).click();
  await expect(page).toHaveURL(/returnTo=/);
  await expect(page.getByRole('button', { name: 'Email me a sign-in link' })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('dreambees:returnTo')))).toBe('/rooms/mainstream?section=conversation');
});
test('a failed creator lookup remains actionable in My studio', async ({ page }, info) => {
  const state = await setup(page, { failCreatorLookup: true });
  await page.goto('/u/me');
  await expect(page.locator('main').getByRole('alert')).toContainText('Your creator profile could not be checked.');
  await expect(page.getByRole('button', { name: 'Save profile and continue' })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('creator-lookup-error.png'), fullPage: true });
  state.failCreatorLookup = false;
  await page.getByRole('button', { name: 'Check again', exact: true }).click();
  await expect(page.locator('.studio-home-identity')).toContainText('Test Creator');
  await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
});
test('successive generation receipts never reuse the previous image or error', async ({ page }, info) => {
  const firstId = '68000000-0000-4000-8000-000000000007';
  const secondId = '68000000-0000-4000-8000-000000000008';
  const job = { id: firstId, user_id: uid, room_id: roomId, prompt: 'The previous image', status: 'succeeded', created_at: new Date().toISOString() };
  const state = await setup(page, { jobs: [job], arts: [{ ...artwork(), generation_id: firstId }] });
  await page.goto('/rooms/mainstream');
  const panel = page.locator('.generation-panel').first();
  await expect(panel.getByRole('link', { name: 'Inspect image' })).toBeVisible();
  state.jobs = [{ ...job, id: secondId, prompt: 'The next request', status: 'running', claimed_at: null }];
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(panel).toContainText('The next request');
  await expect(panel.getByRole('img')).toHaveCount(0);
  await expect(panel.getByRole('link', { name: 'Inspect image' })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('next-request-pending.png'), fullPage: true });
  state.jobs[0].status = 'succeeded';
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(panel).toContainText('The image is not accessible yet.');
  await expect(panel.getByRole('img')).toHaveCount(0);
  state.jobs = [{ ...job, id: '68000000-0000-4000-8000-000000000009', prompt: 'A distinct failed request', status: 'failed', error: 'Provider failure' }];
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(panel).toContainText('A distinct failed request');
  await expect(panel).not.toContainText('The image is not accessible yet.');
  await expect(panel.getByRole('link', { name: 'Inspect image' })).toHaveCount(0);
});
test('all five destinations render without overflow or browser errors', async ({ page }, info) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await setup(page, { arts: [artwork(), { ...artwork('Another test creation'), id: 'another-art', image_url: picture }], battles: [battle()] });
  for (const [name, path] of [['room', '/rooms/mainstream'], ['conversation', '/rooms/mainstream?section=conversation'], ['studio', '/u/me'], ['saved', '/watchlist'], ['battle', `/tournament?battle=${battleId}`], ['account', '/profile']]) {
    await page.goto(path);
    await expect(page.locator('main h1')).toBeVisible();
    await expect(page.locator('.credit-display')).toContainText('100 credits');
    await expect(page.getByText('Loading studio…', { exact: true })).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name).toBe(true);
    await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true });
  }
  expect(errors).toEqual([]);
});

test('approved Living Room visual pass', async ({page},info)=>{
 const items=['An observatory on the wings of a moth','A stair into the quiet moon','A garden under glass'];
 await setup(page,{arts:items.map((prompt,i)=>({...artwork(prompt),id:`visual-${i}`,image_url:`/art/hive/${['moth.webp','stair.webp','pear.webp'][i]}`})),messages:[{id:'m1',room_id:roomId,user_id:uid,creator,created_at:'2026-09-07T12:00:00Z',body:'What if we made the architecture feel alive?'}]});
 for(const [name,path] of [['room','/rooms/mainstream'],['studio','/u/me'],['saved','/watchlist'],['account','/profile']]){
  await page.goto(path);await expect(page.locator('main h1')).toBeVisible();await expect(page.getByText('Loading studio…',{exact:true})).toHaveCount(0);await page.locator('img').evaluateAll(imgs=>imgs.forEach(i=>i.loading='eager'));await expect.poll(()=>page.locator('img').evaluateAll(imgs=>imgs.every(i=>i.complete&&i.naturalWidth>0))).toBe(true);await page.screenshot({path:`.impeccable/review/build-${name}-${info.project.name}.png`,fullPage:true,animations:'disabled'});
  if(name==='room'&&info.project.name==='desktop'){await page.setViewportSize({width:1200,height:760});await page.screenshot({path:'.impeccable/review/hero-repro.png',animations:'disabled'});await page.setViewportSize({width:1280,height:900})}
 }
});

test('account Credits and Honey show the daily drip without a connected external wallet', async ({ page }) => {
  await setup(page);
  await page.goto('/profile');
  await expect(page.locator('.credit-detail')).toContainText('100 credits');
  await expect(page.locator('.credit-detail')).toContainText('25 Honey');
  await expect(page.locator('.credit-detail')).toContainText('20 Credits refill daily');
  await expect(page.locator('.credit-detail')).toContainText('Missed days do not accumulate');
});

test('offline creation preserves the draft and sends no generation request', async ({page}, info) => {
  const state = await setup(page);
  await page.goto('/rooms/mainstream');
  await page.getByLabel('Describe your image').fill('A quiet garden saved while offline');
  await expect(page.getByRole('button', {name:'Generate image',exact:true})).toBeEnabled();
  await page.evaluate(()=>Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>false}));
  await page.getByRole('button', {name:'Generate image',exact:true}).click();
  await expect(page.getByText('You are offline. Your draft is kept. Reconnect before creating an image.')).toBeVisible();
  await expect(page.getByLabel('Describe your image')).toHaveValue('A quiet garden saved while offline');
  expect(state.calls.filter(c=>c.resource==='generate')).toHaveLength(0);
  await page.screenshot({path:info.outputPath('offline-recovery.png'),fullPage:true});
});

test('uncertain request recovery is announced, readable and never repeats generation', async ({page}, info) => {
  const id='68000000-0000-4000-8000-000000000091';
  const prompt='A garden '+ '長い説明'.repeat(100);
  const state=await setup(page,{jobs:[{id,user_id:uid,room_id:roomId,prompt,status:'unknown',created_at:new Date().toISOString()}]});
  await page.goto('/rooms/mainstream');
  const panel=page.locator('.generation-panel').first();
  await expect(panel.getByRole('status').first()).toHaveText('Outcome unconfirmed');
  await panel.getByText('Request details',{exact:true}).click();
  await expect(panel.getByRole('button',{name:'Copy request ID'})).toBeVisible();
  await expect(panel).toContainText(id);
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  expect(state.calls.filter(c=>c.resource==='generate')).toHaveLength(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:info.outputPath('uncertain-recovery.png'),fullPage:true});
});

test('blocked session storage cannot erase an in-memory generation receipt during refresh', async ({page}) => {
  await page.addInitScript(()=>{
    Storage.prototype.setItem=function(){throw new DOMException('Storage blocked','SecurityError');};
  });
  const state=await setup(page);
  await page.goto('/rooms/mainstream');
  await page.getByLabel('Describe your image').fill('Keep this receipt even when storage is blocked');
  await page.getByRole('button',{name:'Generate image',exact:true}).click();
  await expect(page.getByText('Request accepted',{exact:true}).first()).toBeVisible();
  state.jobs=[];
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await expect(page.getByRole('button',{name:'Generate image',exact:true})).toBeDisabled();
  expect(state.calls.filter(c=>c.resource==='generate')).toHaveLength(1);
});


test('overlapping status checks share one request and preserve the accepted generation', async ({page}) => {
  const state = await setup(page);
  await page.goto('/rooms/mainstream');
  await page.getByLabel('Describe your image').fill('A patient garden');
  await page.getByRole('button',{name:'Generate image',exact:true}).click();
  await expect(page.getByText('Request accepted',{exact:true}).first()).toBeVisible();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  let reads = 0;
  await page.route('**/api/studio/generations?**', async route => {
    reads++;
    await gate;
    await route.fulfill({json:{data:state.jobs}});
  });
  await page.getByRole('button',{name:'Check status',exact:true}).first().click();
  await expect.poll(()=>reads).toBe(1);
  await page.evaluate(()=>{for(let i=0;i<6;i++){window.dispatchEvent(new Event('focus'));window.dispatchEvent(new Event('online'));}});
  await page.waitForTimeout(300);
  expect(reads).toBe(1);
  release();
  await expect(page.getByRole('button',{name:'Check status',exact:true}).first()).toBeEnabled();
  await expect(page.getByText('Request accepted',{exact:true}).first()).toBeVisible();
  expect(state.calls.filter(c=>c.resource==='generate')).toHaveLength(1);
});


test('oversized account response fails closed without rendering its contents', async ({page}) => {
  await setup(page);
  await page.route('**/api/auth/me', route=>route.fulfill({json:{user:{id:uid,email:'private-marker-'+ 'x'.repeat(70000)}}}));
  await page.goto('/rooms/mainstream');
  await expect(page.getByRole('button',{name:'Generate image',exact:true})).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('private-marker-');
  await expect(page.getByRole('button',{name:/refresh|try again/i}).first()).toBeVisible();
});
