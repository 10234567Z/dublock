import { defineConfig } from '@playwright/test'
import native from './playwright.native'

// Separate opt-in: one authenticated picture pass and one camera pass.
export default defineConfig({
  ...native,
  testMatch: 'presage-rehearsal.spec.ts',
  timeout: 150000,
})
