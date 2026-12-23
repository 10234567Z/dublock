import { defineConfig } from '@playwright/test'

const port = '4271'
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: './e2e',
  testIgnore: 'presage*.spec.ts',
  timeout: 85000,
  expect: { timeout: 16000 },
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    viewport: { width: 1366, height: 850 },
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: 'npm start', url: `${baseURL}/api/status`, reuseExistingServer: false,
    // An ordinary test run must never start a metered Presage session.
    env: { PORT: port, PRESAGE_API_KEY: '' },
  },
})
