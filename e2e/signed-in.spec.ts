import { expect, test, type Page } from '@playwright/test'

// Needs the local Supabase stack with the workbook imported (README: "Reconcile with the workbook").
// Signs in through the real magic-link flow, reading the email from the local Mailpit inbox.
test.skip(!process.env.E2E_LOCAL_STACK, 'set E2E_LOCAL_STACK=1 with the local Supabase stack running')

const MAILPIT = 'http://127.0.0.1:58324/api/v1'

async function signIn(page: Page) {
  await fetch(`${MAILPIT}/messages`, { method: 'DELETE' })
  await page.goto('/')
  await page.getByLabel('Email').fill('hope@example.test')
  await page.getByRole('button', { name: 'Send magic link' }).click()

  let link: string | undefined
  await expect
    .poll(
      async () => {
        const list = (await (await fetch(`${MAILPIT}/messages`)).json()) as { messages: { ID: string }[] }
        const id = list.messages[0]?.ID
        if (!id) return undefined
        const msg = (await (await fetch(`${MAILPIT}/message/${id}`)).json()) as { Text: string }
        link = msg.Text.match(/https?:\/\/\S+\/auth\/v1\/verify\S*/)?.[0]
        return link
      },
      { timeout: 15_000 },
    )
    .toBeTruthy()
  // The verify link redirects to site_url (port 5173) with the session in the URL fragment. Take the
  // fragment and open it on the dev server under test instead.
  const verified = await fetch(link!, { redirect: 'manual' })
  const fragment = verified.headers.get('location')?.split('#')[1]
  expect(fragment, 'verify redirect should carry a session').toBeTruthy()
  await page.goto(`/#${fragment}`)
  await page.reload() // a hash-only goto is a same-document navigation; reload so the client reads the session
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
}

test('dashboard shows the reconciled net worth', async ({ page }) => {
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(page.getByText('£257,676.88')).toBeVisible()
  await expect(page.getByText('£813,604.85')).toBeVisible()
  await expect(page.getByText('£555,927.97')).toBeVisible()
})

test('accounts: lists the register and records a balance', async ({ page }) => {
  await signIn(page)
  await page.getByRole('link', { name: 'Accounts' }).click()
  await expect(page.getByRole('cell', { name: 'Mortgage' })).toBeVisible()
  await page.getByLabel('New balance for Cash - Vanessa').fill('3000')
  await page.getByLabel('New balance for Cash - Vanessa').press('Enter')
  await expect(page.getByLabel('New balance for Cash - Vanessa')).toHaveValue('')
})

test('fx: validates a new rate', async ({ page }) => {
  await signIn(page)
  await page.getByRole('link', { name: 'FX' }).click()
  await expect(page.getByRole('cell', { name: 'GHS' }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Save rate' }).click()
  await expect(page.getByText('Use a 3-letter currency code')).toBeVisible()
})

// Also needs `supabase functions serve --env-file supabase/functions/.env` and `node scripts/mock_t212.ts`,
// and the mock connection from the README ("Try it without a real key").
test('investments: syncs Trading 212 from the browser and lists positions', async ({ page }) => {
  test.skip(!process.env.E2E_T212_MOCK, 'set E2E_T212_MOCK=1 with the function and mock running')
  await signIn(page)
  await page.getByRole('link', { name: 'Investments' }).click()
  await page.getByRole('button', { name: 'Sync Trading 212 now' }).click()
  await expect(page.getByText('2 positions synced')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Apple')).toBeVisible()
  await expect(page.getByText('Vanguard S&P 500 UCITS ETF')).toBeVisible()
  await expect(page.getByRole('cell', { name: /T212 ISA Hope/ })).toBeVisible()
})
