import { test, expect } from '@playwright/test';
import { walletFixture, accountA, accountB } from '../../scripts/wallet-fixture.mjs';

async function setup(page, handler) {
  // Browser requests cannot reach external services. All wallet data and auth
  // events below are synthetic fixtures; the server uses a reserved invalid URL.
  await page.route('**/*', route => new URL(route.request().url()).origin === 'http://127.0.0.1:3177' ? route.continue() : route.abort());
  await page.route('**/api/wallet', handler);
  await page.goto('/wallet');
  await expect(page.getByRole('heading', { name: 'Sign in to see your balances' })).toBeVisible();
}
async function identity(page, id) {
  await page.evaluate(id => {
    const channel = new BroadcastChannel('sb-wallet-fixture-auth-token');
    channel.postMessage({ event: id ? 'SIGNED_IN' : 'SIGNED_OUT', session: id ? { user: { id } } : null });
    channel.close();
  }, id);
}
test('private receipts show exact results, expand with keyboard, and fit the viewport', async ({ page }, info) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const fixture = walletFixture();
  fixture.entries[0].title = 'A long battle title · مرحباً · 世界 · ' + 'Resilient'.repeat(8);
  await setup(page, route => route.fulfill({ json: fixture }));
  await identity(page, accountA);
  await expect(page.getByRole('heading', { name: 'Entry receipts' })).toBeVisible();
  await expect(page.getByText('−0.000000001 devnet SOL', { exact: true })).toBeVisible();
  const second = page.locator('details').nth(1);
  await second.locator('summary').focus(); await page.keyboard.press('Enter');
  await expect(second).toHaveAttribute('open', '');
  await expect(second.getByText('Your prize and bonus were less than your entry cost.')).toBeVisible();
  await expect(second.getByText('88 credits', { exact: true })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(accountA);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('wallet-receipts.png') });
  expect(errors).toEqual([]);
});
test('account switching and sign-out clear the previous private wallet before the next response', async ({ page }) => {
  let pending, hold = false;
  await setup(page, route => { if (hold) { pending = route; return; } return route.fulfill({ json: walletFixture() }); });
  await identity(page, accountA); await expect(page.getByRole('heading', { name: 'Entry receipts' })).toBeVisible();
  hold = true; await identity(page, accountB);
  await expect(page.getByRole('status')).toContainText('Loading your wallet');
  await expect(page.getByText('Freestyle · prize below entry cost')).toHaveCount(0);
  await expect.poll(() => !!pending).toBe(true);
  await pending.fulfill({ json: { ...walletFixture(), entries: [] } });
  await expect(page.getByText('No entries yet.', { exact: false })).toBeVisible();
  await identity(page, null);
  await expect(page.getByRole('heading', { name: 'Sign in to see your balances' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Available balances' })).toHaveCount(0);
});
test('invalid receipts fail closed and retry recovers to an honest empty state', async ({ page }) => {
  let valid = false;
  await setup(page, route => route.fulfill({ json: valid ? { ...walletFixture(), entries: [] } : { balances: [] } }));
  await identity(page, accountA);
  await expect(page.locator('main').getByRole('alert')).toContainText('Your wallet couldn’t load');
  await expect(page.getByRole('heading', { name: 'Available balances' })).toHaveCount(0);
  valid = true; await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('No entries yet.', { exact: false })).toBeVisible();
});
