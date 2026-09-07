import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser', testMatch: '**/solana-freeze.production.mjs', workers: 1,
  use: { baseURL: 'http://127.0.0.1:3178', browserName: 'chromium' },
  webServer: {
    command: 'node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3178',
    url: 'http://127.0.0.1:3178', reuseExistingServer: false,
    env: { NEXT_PUBLIC_ENABLE_SOLANA_PREVIEW: 'true', NEXT_PUBLIC_SUPABASE_URL: 'https://freeze-fixture.supabase.invalid', NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'fixture', SUPABASE_SECRET_KEY: '', SUPABASE_SERVICE_ROLE_KEY: '' },
  },
});
