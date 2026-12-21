import { defineConfig, devices } from '@playwright/test'
import {
  AIRCRAFT_RECORDING,
  CROWDED,
  CROWDED_PORT,
  DEFAULT_PORT,
  PORT,
  RECORDING,
  UPDATES,
  UPDATES_PORT,
} from './e2e/recording'

// The production build runs on the timetable source, with MYLDER_SOURCE unset as production
// meets it, and SIRI-ET's updates from their recording, which brings its own timetable and clock,
// with the weekday recording's aircraft. A second server on the same build runs with updates off
// too, as a deployment that forgets both would, to prove the default source, the timetable,
// starts; a third the same as the first with the aircraft off, for the delays' tests, which start
// its clock themselves; and a fourth on the crowded timetable, where more trains stand at one stop
// than its panel lists before "Show all". All but the first have the aircraft off, so no test
// calls adsb.lol.

/** The timetable source as production meets it, with SIRI-ET's updates from the recording. */
const onSiriEt = (port: number) =>
  `env -u MYLDER_SOURCE -u MYLDER_TIMETABLE_FROM npm start -- --port ${port}`

export default defineConfig({
  testDir: './e2e',
  // The GitHub Pages demo's own tests run on its static build (playwright.demo.config.ts).
  testIgnore: 'demo/**',
  fullyParallel: true,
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
  // Started in order, so the others start on the first one's build.
  webServer: [
    {
      command: `npm run build && ${onSiriEt(PORT)}`,
      port: PORT,
      env: {
        MYLDER_UPDATES: `recording:${RECORDING}`,
        MYLDER_AIRCRAFT_SOURCE: `recording:${AIRCRAFT_RECORDING}`,
      },
      reuseExistingServer: !process.env.CI,
    },
    {
      // Unset, not empty, whatever the shell running the tests sets: the default as production
      // would meet it, on the deployed timetable.
      command: `env -u MYLDER_SOURCE -u MYLDER_TIMETABLE_FROM -u MYLDER_UPDATES npm start -- --port ${DEFAULT_PORT}`,
      port: DEFAULT_PORT,
      env: { MYLDER_AIRCRAFT_SOURCE: 'off' },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: onSiriEt(UPDATES_PORT),
      port: UPDATES_PORT,
      env: { MYLDER_UPDATES: `recording:${UPDATES}`, MYLDER_AIRCRAFT_SOURCE: 'off' },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `env -u MYLDER_SOURCE -u MYLDER_UPDATES npm start -- --port ${CROWDED_PORT}`,
      port: CROWDED_PORT,
      env: { MYLDER_TIMETABLE_FROM: CROWDED, MYLDER_AIRCRAFT_SOURCE: 'off' },
      reuseExistingServer: !process.env.CI,
    },
  ],
})
