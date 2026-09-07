import { test, expect } from '@playwright/test';
const battle = '38000000-0000-4000-8000-000000000003';
test('production blocks frozen routes even with local-preview flag enabled', async ({ request }) => {
  const paths = ['/wallet', '/wallet/opengraph-image', '/wallet/twitter-image', '/api/wallet', '/api/wallet/custody', '/api/wallet/history', '/api/wallet/deposit', '/api/wallet/withdraw', '/api/admin/treasury/fees', `/api/battles/${battle}/wagers`, `/api/battles/${battle}/wagers/claim`];
  for (const path of paths) {
    for (const method of ['GET', 'POST']) {
      const response = await request.fetch(path, { method });
      expect(response.status(), `${method} ${path}`).toBe(404);
      expect(response.headers()['cache-control']).toContain('no-store');
      expect(await response.text()).not.toMatch(/treasury|genesisHash|SOL_DEVNET/);
    }
  }
  for (const asset of ['SOL', 'SOL_DEVNET']) {
    const response = await request.post(`/api/battles/${battle}/entry`, { headers: { Origin: 'http://localhost:3178' }, data: { asset } });
    expect(response.status()).toBe(404);
  }
});
test('production account and navigation expose email sign-in without wallet discovery', async ({ page }) => {
  await page.route('**/api/auth/me', r => r.fulfill({ status: 401, json: { user: null } }));
  const response = await page.goto('/profile');
  await expect(page.getByLabel('Email address')).toBeVisible();
  await expect(page.locator('a[href="/wallet"]')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/Solana|Open wallet|wallet detected/);
  expect(response.headers()['content-security-policy']).not.toContain('solana.com');
});
