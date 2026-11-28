import { defineConfig } from '@playwright/test'

// E2E_LOCAL_STACK=1 runs the signed-in specs against the local Supabase stack. A separate dev server
// (port 5174) is started with the local URL and key, which override .env.local (it may point at a
// hosted project), so it never collides with a dev server you already have running on 5173.
const local = Boolean(process.env.E2E_LOCAL_STACK)
const localKey = process.env.LOCAL_SUPABASE_PUBLISHABLE_KEY
if (local && !localKey) throw new Error('Set LOCAL_SUPABASE_PUBLISHABLE_KEY (supabase status -o env | grep PUBLISHABLE_KEY)')

const port = local ? 5174 : 5173

export default defineConfig({
  testDir: 'e2e',
  webServer: {
    command: `npm run dev -- --port ${port}${local ? " --bypass-lock" : ""}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !local,
    ...(local && { env: { VITE_SUPABASE_URL: 'http://127.0.0.1:58321', VITE_SUPABASE_PUBLISHABLE_KEY: localKey! } }),
  },
  use: { baseURL: `http://localhost:${port}` },
})
