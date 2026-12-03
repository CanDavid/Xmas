import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium', baseURL: 'http://127.0.0.1:4175', trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run build -- --outDir .e2e-dist && npm run preview -- --outDir .e2e-dist --host 127.0.0.1 --port 4175 --strictPort',
    url: 'http://127.0.0.1:4175/Xmas/',
    env: { VITE_SUPABASE_URL: 'https://xmas-fixture.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'test-fixture-key' },
    timeout: 90000,
  },
});
