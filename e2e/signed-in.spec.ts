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

// The exact workbook figures are asserted by `npm run reconcile` (against the workbook's own accounts); live
// accounts added later (Monzo, Trading 212) legitimately change the dashboard total, so only its shape is checked here.
test('dashboard shows net worth, assets and liabilities', async ({ page }) => {
  await signIn(page)
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  for (const label of ['Net worth', 'Total assets', 'Total liabilities']) {
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible()
  }
  await expect(page.getByText(/^£[\d,]+\.\d{2}$/).first()).toBeVisible()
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

// Needs the Monzo mock (`node scripts/mock_monzo.ts`), `supabase functions serve --env-file supabase/functions/.env`
// with APP_URL=http://localhost:5174, and the workbook imported (budget plan).
test('monzo: connect, sync, categorise with a rule, see it in the budget', async ({ page }) => {
  test.skip(!process.env.E2E_MONZO_MOCK, 'set E2E_MONZO_MOCK=1 with the Monzo mock and functions running')
  await signIn(page)
  await page.getByRole('link', { name: 'Transactions' }).click()

  // OAuth: browser goes to the (mock) Monzo page, which approves and returns through the function to the app.
  await page.getByRole('button', { name: /Connect Monzo|Reconnect Monzo/ }).click()
  await expect(page).toHaveURL(/monzo=connected/, { timeout: 30_000 })
  await expect(page.getByText(/Monzo connected\. Open the Monzo app and approve access/)).toBeVisible()

  await page.getByRole('button', { name: 'Sync Monzo now' }).click()
  await expect(page.getByText(/2 accounts, \d+ transactions read/)).toBeVisible({ timeout: 60_000 })

  // The salary arrives uncategorised; a rule categorises it.
  await page.getByLabel('Search description').fill('ACME')
  await expect(page.getByRole('cell', { name: 'ACME LTD SALARY' })).toBeVisible()
  await page.getByText(/^Rules \(/).click()
  await page.getByLabel('Match text').fill('ACME LTD')
  await page.getByLabel('Category for this rule').selectOption({ label: 'Salary - Hope' })
  await page.getByRole('button', { name: 'Add rule' }).click()
  await page.getByRole('button', { name: 'Apply rules to uncategorised' }).click()
  await expect(page.getByText(/\d+ categorised\./)).toBeVisible()
  await expect(page.getByLabel(/Category for ACME LTD SALARY/)).toHaveValue(/.+/)

  // Transfers can be excluded by hand.
  await page.getByLabel('Search description').fill('pot_')
  await page.getByLabel(/Category for pot_/).selectOption({ label: 'Transfer (excluded)' })
  await expect(page.getByLabel(/Category for pot_/)).toHaveValue('__transfer__')

  await page.getByRole('link', { name: 'Budget' }).click()
  await expect(page.getByRole('heading', { name: 'Budget' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Mortgage' })).toBeVisible()
  await expect(page.getByText('Savings rate')).toBeVisible()
})

// Phase 6 screens, against the imported workbook data (README: "Import and reconcile with the workbook").
test('income and tax: matches the workbook for Hope', async ({ page }) => {
  await signIn(page)
  await page.getByRole('link', { name: 'Income & Tax' }).click()
  await expect(page.getByRole('heading', { name: /Income & tax/ })).toBeVisible()
  await expect(page.getByText('£84,661.40')).toBeVisible() // net salary
  await expect(page.getByText('£23,850.00')).toBeVisible() // net bonus
  await expect(page.getByText('Effective rate', { exact: true })).toBeVisible()
})

test('pensions: projects each pot to retirement', async ({ page }) => {
  await signIn(page)
  await page.getByRole('link', { name: 'Pensions' }).click()
  await expect(page.getByRole('heading', { name: 'Pensions' })).toBeVisible()
  await expect(page.getByRole('cell', { name: /Pension - BofA/ })).toBeVisible()
  await expect(page.getByText('£383,037.08')).toBeVisible() // 86,000 grown 15 years at 10%
  await expect(page.getByLabel(/employer percentage of base salary/)).toHaveValue('12.5')
})

test('student loans: schedules, ledger rate and a CSV import that rejects bad rows and skips duplicates', async ({ page }) => {
  await signIn(page)
  await page.getByRole('link', { name: 'Student loans' }).click()
  await expect(page.getByRole('heading', { name: 'Student loans' })).toBeVisible()
  await expect(page.getByText('Balance-weighted rate from the ledger')).toBeVisible()
  await expect(page.getByText('Balance over time')).toBeVisible()
  await expect(page.getByRole('cell', { name: 'A. Monthly only' })).toBeVisible()

  // A file with one bad row is reported line by line and nothing is imported from it.
  await page.getByLabel('Loan transactions CSV file').setInputFiles({
    name: 'bad.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Date,LoanID,Description,Principal,Interest,Fees\nnot-a-date,Loan 9,Oops,x,0,0\n'),
  })
  await expect(page.getByText(/0 valid rows, 1 problem/)).toBeVisible()
  await expect(page.getByText(/Line 2: date "not-a-date"/)).toBeVisible()
  await expect(page.getByRole('button', { name: /Import 0 rows/ })).toBeDisabled()

  // A row that is already in the ledger imports as a no-op, so the balance is unchanged.
  await page.getByLabel('Loan transactions CSV file').setInputFiles({
    name: 'dup.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('Date,LoanID,Description,Principal,Interest,Fees\n2022-08-31,Loan 1,Interest Accrual,0,5.79,0\n'),
  })
  await expect(page.getByText(/1 valid row, 0 problems/)).toBeVisible()
  await page.getByRole('button', { name: 'Import 1 row' }).click()
  await expect(page.getByText(/Imported\. Balances and rates/)).toBeVisible()
})

test('wealth model: projects, takes what-ifs and saves a scenario', async ({ page }) => {
  await signIn(page)
  await page.getByRole('link', { name: 'Wealth Model' }).click()
  await expect(page.getByRole('heading', { name: 'Wealth model' })).toBeVisible()
  await expect(page.getByText('Net worth in 30 years')).toBeVisible()
  const base = await page.getByText('Net worth in 10 years').locator('xpath=following-sibling::p[1]').innerText()

  await page.getByLabel('Investment growth (fraction, 0.10 = 10%)').fill('0.02')
  const lower = await page.getByText('Net worth in 10 years').locator('xpath=following-sibling::p[1]').innerText()
  expect(lower).not.toBe(base)

  const name = `e2e scenario ${Date.now()}`
  await page.getByPlaceholder('e.g. Cautious 6% growth').fill(name)
  await page.getByRole('button', { name: 'Save scenario' }).click()
  await expect(page.getByRole('cell', { name: new RegExp(name) })).toBeVisible()
  await page.getByRole('row', { name: new RegExp(name) }).getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('cell', { name: new RegExp(name) })).toHaveCount(0)
})

test('settings and the GBPUSD tool', async ({ page }) => {
  await signIn(page)
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Assumptions' })).toBeVisible()
  await expect(page.getByText('hope@example.test')).toBeVisible()
  // Change an assumption and put it back (3.5 is never the stored value); each save updates today's dated value.
  const inflation = page.getByLabel('Inflation', { exact: true })
  await inflation.fill('3.5')
  await page.getByRole('button', { name: 'Save' }).first().click()
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0) // saved and reloaded
  await expect(page.getByLabel('Inflation', { exact: true })).toHaveValue('3.5')
  await page.getByLabel('Inflation', { exact: true }).fill('2')
  await page.getByRole('button', { name: 'Save' }).first().click()
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0)
  await expect(page.getByLabel('Inflation', { exact: true })).toHaveValue('2')

  await page.getByRole('link', { name: 'FX' }).click()
  await expect(page.getByRole('heading', { name: 'GBPUSD forward conversion' })).toBeVisible()
  await expect(page.getByText('Average effective rate')).toBeVisible()
  await page.getByPlaceholder(/\d\.\d{4}/).fill('1.35')
  await expect(page.getByText('60,000.00')).toBeVisible() // 60 months x 1,000
  await expect(page.getByText(/79,517\.\d\d/)).toBeVisible() // workbook: 79,517.50 at spot 1.35
})
