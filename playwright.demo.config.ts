import { defineConfig, devices } from '@playwright/test'
import { DEMO_PORT as PORT } from './scripts/ports.ts'

// The GitHub Pages demo (ADR 0013, as ADR 0020 amends it), served from out/ as Pages serves it;
// build it first with `npm run demo`. Its tracker runs in the page's Web Worker on the SIRI-ET
// recording's timetable and messages, at the recording's clock from its start at the first ask.

export default defineConfig({
  testDir: './e2e/demo',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
    // Optional override for sandboxes that ship a different Chromium build.
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run demo:serve',
    port: PORT,
    env: { PORT: String(PORT) },
    reuseExistingServer: !process.env.CI,
  },
})
