import { defineConfig } from '@playwright/test'
import standard from './playwright.config'

const baseURL = 'http://127.0.0.1:4272'
export default defineConfig({
  ...standard,
  testIgnore: [],
  testMatch: 'presage.spec.ts',
  use: { ...standard.use, baseURL },
  webServer: { command: 'npm start', url: `${baseURL}/api/status`, env: { PORT: '4272' }, reuseExistingServer: false },
})
