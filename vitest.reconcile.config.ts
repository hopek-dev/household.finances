import path from 'node:path'
import { defineConfig } from 'vitest/config'

// Separate from the unit-test config: reconciliation needs a live database and the workbook extract.
export default defineConfig({
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: { include: ['scripts/**/*.check.ts'] },
})
