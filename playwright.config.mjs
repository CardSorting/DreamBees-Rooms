import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser', fullyParallel: false, workers: 1, retries: 0, timeout: 30000,
  use: { baseURL: 'http://127.0.0.1:3177', browserName: 'chromium', channel: process.env.PLAYWRIGHT_CHANNEL || undefined, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: 'node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3177',
    url: 'http://127.0.0.1:3177/wallet', reuseExistingServer: false, timeout: 120000,
    env: { NEXT_PUBLIC_ENABLE_SOLANA_PREVIEW: 'true', NEXT_PUBLIC_SUPABASE_URL: 'https://wallet-fixture.supabase.invalid', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture_only',
      SUPABASE_SECRET_KEY: '', SUPABASE_SERVICE_ROLE_KEY: '', SOLANA_RPC_URL: '', SOLANA_WITNESS_RPC_URL: '' },
  },
});
