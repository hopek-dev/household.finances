import { expect, test, type Page } from '@playwright/test'

// Needs the local Supabase stack with the workbook imported (README: "Reconcile with the workbook").
// Signs in through the real magic-link flow, reading the email from the local Mailpit inbox.
test.skip(!process.env.E2E_LOCAL_STACK, 'set E2E_LOCAL_STACK=1 with the local Supabase stack running')

const MAILPIT = 'http://127.0.0.1:58324/api/v1'

async function signIn(page: Page) {
  await fetch(`${MAILPIT}/messages`, { method: 'DELETE' })
  await page.goto('/')
  await page.getByLabel('Email').fill('hope@example.test')
  await page.getByRole('button', { name: 'Email me a sign-in link instead' }).click()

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
  await expect(page.getByRole('listitem', { name: 'Mortgage', exact: true })).toBeVisible()
  // Monzo accounts take balances from Monzo only, so record one on a hand-kept account.
  await expect(page.getByLabel('New balance for Cash - Vanessa')).toHaveCount(0)
  await page.getByRole('listitem', { name: 'Vanessa Student Loan', exact: true }).getByRole('button').first().click()
  await page.getByLabel('New balance for Vanessa Student Loan').fill('14300')
  // A real click: it fails if another card is drawn over the button.
  await page.getByRole('button', { name: 'Save balance' }).click()
  await expect(page.getByLabel('New balance for Vanessa Student Loan')).toHaveValue('')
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
  await page.getByRole('tab', { name: 'Monzo' }).click()
  await page.getByRole('button', { name: /Connect Monzo|Reconnect Monzo/ }).click()
  await expect(page).toHaveURL(/monzo=connected/, { timeout: 30_000 })
  await expect(page.getByText(/Monzo connected\. Open the Monzo app and approve access/)).toBeVisible()

  await page.getByRole('tab', { name: 'Monzo' }).click()
  await page.getByRole('button', { name: 'Sync Monzo now' }).click()
  await expect(page.getByText(/2 accounts, \d+ transactions read/)).toBeVisible({ timeout: 60_000 })
  // Anything else Monzo hands over without a type filter is reported, not stored (the mock returns one extra).
  await expect(page.getByText(/Monzo also returned 1 account\(s\) that are not synced: Mock Flex/)).toBeVisible()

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
  await page.getByRole('tab', { name: 'Pots and contributions' }).click()
  await expect(page.getByRole('cell', { name: /BofA/ })).toBeVisible()
  await expect(page.getByText('£383,037.08').first()).toBeVisible() // 86,000 grown 15 years at 10%
  await page.getByRole('button', { name: 'Edit' }).click()
  await expect(page.getByLabel(/employer percentage of base salary/)).toHaveValue('12.5')
})

test('student loans: overview, table tabs, and statement upload that rejects bad rows, skips duplicates and keeps repeats', async ({ page }) => {
  await signIn(page)
  await page.getByRole('link', { name: 'Student Loans' }).click()
  await expect(page.getByRole('heading', { name: 'Student loans' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText(/Ledger rate \(weighted by balance\)/)).toBeVisible()
  await expect(page.getByText('Balance over time')).toBeVisible()
  await expect(page.getByRole('cell', { name: 'A. Monthly only' })).toBeVisible()

  // Table views of the loan cash flows. Expected values are the workbook's own: Loan 1 ends at $64,936.19.
  await page.getByRole('tab', { name: 'Ledger' }).click()
  await expect(page).toHaveURL(/tab=ledger/)
  const panel = page.getByRole('tabpanel')
  await page.getByLabel('Ledger loan').selectOption({ index: 1 }) // the first loan, after "Both loans"
  await expect(page.getByText(/222 lines\./)).toBeVisible()
  await expect(panel.getByRole('row').nth(1)).toContainText('2026-09-30') // newest line first
  await expect(panel.getByRole('row').nth(1)).toContainText('$64,936.19') // running balance after it
  await page.getByLabel('Ledger search').fill('Payment')
  await expect(panel.getByRole('row').nth(1)).toContainText('Payment Received')
  await page.getByLabel('Ledger search').fill('')

  await page.getByRole('tab', { name: 'Monthly summary' }).click()
  await page.getByLabel('Monthly loan').selectOption({ index: 1 })
  await expect(panel.getByRole('row').nth(1)).toContainText('2026-09')
  await expect(panel.getByRole('row').nth(1)).toContainText('$64,936.19') // closing balance for the month

  await page.getByRole('tab', { name: 'Repayment schedule' }).click()
  await expect(page.getByText(/months to clear, starting/)).toBeVisible()
  await page.getByLabel('Projection for').selectOption('vanessa')
  await expect(page.getByRole('columnheader', { name: 'Principal repaid' })).toBeVisible()

  // Statement upload
  await page.getByRole('tab', { name: 'Upload statements' }).click()
  const header = 'Date,LoanID,Description,Principal,Interest,Fees'
  const csv = (...lines: string[]) => [header, ...lines].join('\n')
  const upload = (name: string, body: string) =>
    page.getByLabel('Loan statement files').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(body) })
  await upload('bad.csv', csv('not-a-date,Loan 9,Oops,x,0,0'))
  await expect(page.getByText(/Line 2: date "not-a-date"/)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Import \d+ line/ })).toHaveCount(0)

  // A line already in the ledger is recognised: nothing new, so nothing to import.
  await upload('dup.csv', csv('2022-08-31,Loan 1,Interest Accrual,0,5.79,0'))
  await expect(page.getByText(/0 new, 1 already stored/)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Import 0 lines/ })).toBeDisabled()

  // A charge and its reversal on an old date: imports once, nets to zero (the workbook balances stay reconciled),
  // and a second upload finds everything already stored.
  const stmt = csv('2021-08-25,Loan 2,Interest Accrual,0,10.00,0', '2021-08-25,Loan 2,Reversal: Interest Accrual,0,-10.00,0')
  await upload('uas-statement.csv', stmt)
  await expect(page.getByText(/Ledger balance at 2021-08-25 after this import/)).toBeVisible()
  // Re-runnable: the first run stores the lines, later runs find them already there.
  await expect(page.getByText(/[02] new, [02] already stored\./).first()).toBeVisible()
  if ((await page.getByText('2 new, 0 already stored.').count()) > 0) {
    await page.getByRole('button', { name: /^Import 2 lines/ }).click()
    await expect(page.getByText(/Imported: 2 new, 0 already stored/)).toBeVisible()
  }
  await upload('uas-statement-again.csv', stmt)
  await expect(page.getByText(/This exact file was imported before/).first()).toBeVisible()
  await expect(page.getByText(/0 new, 2 already stored/).first()).toBeVisible()
})

test('student loans what-if: a one-off payment in June 2027, pausing payments, validation and saved scenarios', async ({ page }) => {
  await signIn(page)
  await page.goto('/student-loans?tab=whatif') // the tab is in the address, so it can be linked and refreshed
  await expect(page.getByRole('tab', { name: 'What-if' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('Make a change above, or pick a quick scenario')).toBeVisible()

  // A one-off £10,000 in June 2027 across both loans saves interest and time.
  await page.getByLabel('One-off month').fill('2027-06')
  await page.getByLabel('One-off amount').fill('10000')
  await page.getByRole('button', { name: 'Add payment' }).click()
  await expect(page.getByText(/£10,000\.00 in 2027-06 to both loans/)).toBeVisible()
  const result = page.getByRole('table', { name: /compared with the what-if/ })
  await expect(result.getByRole('row', { name: /Both loans: interest paid/ })).toContainText(/\(£/) // interest goes down: red, in brackets
  await expect(result.getByRole('row', { name: /Hope.s loans cleared/ })).toBeVisible()
  await expect(page.getByRole('img', { name: /combined student loan balance/ })).toBeVisible()

  // Saving it, and keeping it out of the net-worth scenarios on the Wealth page.
  const name = `e2e what-if ${Date.now()}`
  await page.getByLabel('Scenario name').fill(name)
  await page.getByRole('button', { name: 'Save scenario' }).click()
  await expect(page.getByRole('cell', { name })).toBeVisible()
  await page.getByRole('link', { name: 'Wealth Model' }).click()
  await expect(page.getByRole('heading', { name: 'Wealth model' })).toBeVisible()
  await expect(page.getByRole('cell', { name: new RegExp(name) })).toHaveCount(0)
  await page.goto('/student-loans?tab=whatif')
  await page.getByText(/Saved scenarios \(/).click()
  const saved = page.getByRole('row', { name: new RegExp(name) })
  await expect(saved).toBeVisible()
  await saved.getByRole('button', { name: 'Load' }).click()
  await expect(page.getByText(/£10,000\.00 in 2027-06 to both loans/)).toBeVisible()
  await saved.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('row', { name: new RegExp(name) })).toHaveCount(0)

  // A quick scenario replaces the inputs; pausing payments costs interest.
  await page.getByRole('button', { name: 'Pause payments for 3 months' }).click()
  await expect(page.getByText(/From 2027-03: £0\.00 a month \(paused\)/)).toBeVisible()
  await expect(result.getByRole('row', { name: /Both loans: interest paid/ })).toContainText('+£')

  // Bad input is explained, not silently ignored.
  await page.getByRole('button', { name: 'Reset' }).click()
  await page.getByText('More options').click()
  await page.getByLabel('Interest rate').fill('abc')
  await expect(page.getByRole('alert')).toContainText('Interest rate')
  await page.getByLabel('Interest rate').fill('')

  // The one-off impact grid.
  await page.getByText('What would a one-off payment save?').click()
  await expect(page.getByRole('table', { name: 'Savings from a one-off payment' }).getByText(/sooner|same end date/).first()).toBeVisible()
})

test("Vanessa's repayments start on a date you set, independent of Hope's loans", async ({ page }) => {
  await signIn(page)
  const status = page.getByText(/Payments are assumed to start in|No start date is set: no payments are assumed/)
  const clear = async () => {
    await page.goto('/settings')
    await expect(status).toBeVisible()
    const button = page.getByRole('button', { name: 'Not decided yet' })
    if (await button.isEnabled()) {
      await button.click()
      await expect(page.getByText('No start date is set: no payments are assumed.')).toBeVisible()
    }
  }

  try {
    await clear() // start from "not decided yet"
    await page.goto('/student-loans')
    await expect(page.getByText('Start date not set')).toBeVisible()
    await expect(page.getByText(/No start date is set yet, so none are assumed/)).toBeVisible()

    // Decide a start: payments are triggered from that month, whatever Hope is doing.
    await page.goto('/settings')
    await page.getByLabel('Vanessa starts paying from').fill('2028-03')
    await page.getByRole('button', { name: 'Save start date' }).click()
    await expect(page.getByText('Payments are assumed to start in 2028-03.')).toBeVisible()

    await page.goto('/student-loans')
    await expect(page.getByText('paying from 2028-03')).toBeVisible()
    await expect(page.getByText(/Her payments begin in 2028-03/)).toBeVisible()
    await expect(page.getByText(/^Cleared \d{4}-\d{2}$/)).toBeVisible()

    // The what-if tab starts from it and can try another date, or none, without saving anything.
    await page.getByRole('tab', { name: 'What-if' }).click()
    await page.getByText('More options').click()
    await expect(page.getByText(/Vanessa starts paying \(now: 2028-03\)/)).toBeVisible()
    await page.getByLabel('Vanessa start mode').selectOption('month')
    await page.getByLabel('Vanessa start month').fill('2027-06')
    const result = page.getByRole('table', { name: /compared with the what-if/ })
    const starts = result.getByRole('row', { name: /Vanessa starts paying/ })
    await expect(starts).toContainText('2028-03')
    await expect(starts).toContainText('2027-06')
    await page.getByLabel('Vanessa start mode').selectOption('none')
    await expect(starts).toContainText('not decided yet')
    await expect(result.getByRole('row', { name: /Vanessa.s loan cleared/ })).toContainText('not paying yet')

    // The schedule tab explains the same thing.
    await page.getByRole('tab', { name: 'Repayment schedule' }).click()
    await page.getByLabel('Projection for').selectOption('vanessa')
    await expect(page.getByText(/Vanessa's payments begin in 2028-03, a date you set/)).toBeVisible()
  } finally {
    await clear() // leave the shared test data as it was found
  }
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
  // Change an assumption to something different from what is stored, then put the original back. Each save updates
  // today's dated value, so the test must not assume what the stored value is.
  const inflation = page.getByLabel('Inflation', { exact: true })
  const original = await inflation.inputValue()
  const changed = original === '3.5' ? '4.5' : '3.5'
  await inflation.fill(changed)
  await page.getByRole('button', { name: 'Save', exact: true }).first().click()
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0) // saved and reloaded
  await expect(page.getByLabel('Inflation', { exact: true })).toHaveValue(changed)
  await page.getByLabel('Inflation', { exact: true }).fill(original)
  await page.getByRole('button', { name: 'Save', exact: true }).first().click()
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)
  await expect(page.getByLabel('Inflation', { exact: true })).toHaveValue(original)

  await page.getByRole('link', { name: 'FX' }).click()
  await expect(page.getByRole('heading', { name: 'GBPUSD forward conversion' })).toBeVisible()
  await expect(page.getByText('Average effective rate')).toBeVisible()
  await page.getByLabel('Spot (USD per GBP)').fill('1.35')
  await page.getByLabel('Spot (USD per GBP)').press('Enter')
  await expect(page.getByText('60,000.00')).toBeVisible() // 60 months x 1,000
  await expect(page.getByText(/79,517\.\d\d/)).toBeVisible() // workbook: 79,517.50 at spot 1.35
  await page.getByRole('button', { name: 'Use the live spot again' }).click()
  await expect(page.getByRole('button', { name: 'Use the live spot again' })).toHaveCount(0)
})

test('statements: upload several card and Wise files at once, skip overlaps, record the balance', async ({ page }) => {
  await signIn(page)
  const ts = Date.now()
  const names = { a: `E2E Card A ${ts}`, b: `E2E Card B ${ts}`, w: `E2E Wise EUR ${ts}` }
  const file = (n: string) => `${n.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`
  await page.getByRole('link', { name: 'Statements' }).click()

  const add = async (name: string, kind: string, currency: string) => {
    await page.getByRole('textbox', { name: 'Name' }).fill(name)
    await page.getByLabel('Type').selectOption(kind)
    await page.getByLabel('Currency').fill(currency)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByRole('list', { name: 'Your cards and accounts' }).getByText(name)).toBeVisible()
  }
  await add(names.a, 'credit_card', 'GBP')
  await add(names.b, 'credit_card', 'GBP')
  await add(names.w, 'wise', 'EUR')

  const csvA = ['Statement for card ending 1234', 'Date,Description,Amount', '05 Nov 2026,TESCO STORES 3412,23.45', '06 Nov 2026,AMAZON UK,"1,019.99"', '06 Nov 2026,PAYMENT RECEIVED - THANK YOU,-500.00', '07 Nov 2026,COFFEE,3.20', '07 Nov 2026,COFFEE,3.20'].join('\n')
  const csvB = ['Date,Details,Paid out,Paid in,Balance', '01/11/2026,RENT SHARE,800.00,,1200.00', '03/11/2026,REFUND,,25.00,1225.00'].join('\n')
  const csvW = ['ID,Date,Amount,Currency,Description,Running Balance', `CARD-${ts},2026-11-02 10:00:00,-12.50,EUR,Cafe,87.50`, `TRANSFER-${ts},2026-11-03 09:00:00,100.00,EUR,Top up,187.50`].join('\n')
  const upload = (items: [string, string][]) =>
    page.getByLabel('Statement files').setInputFiles(items.map(([n, body]) => ({ name: file(n), mimeType: 'text/csv', buffer: Buffer.from(body) })))
  const card = (n: string) => page.getByRole('heading', { name: file(n) }).locator('xpath=ancestor::div[contains(@class,"rounded-lg")][1]')

  await upload([[names.a, csvA], [names.b, csvB], [names.w, csvW]])
  // Each file picked its account from the file name.
  await expect(card(names.a).getByLabel(`Account for ${file(names.a)}`)).not.toHaveValue('')
  await expect(card(names.b).getByText(/2 transactions, 2026-11-01 to 2026-11-03/)).toBeVisible()
  await expect(card(names.w).getByText(/2 transactions, 2026-11-02 to 2026-11-03/)).toBeVisible()

  // Card A shows purchases as positive numbers: flip them, and record what is owed at statement end.
  await card(names.a).getByLabel('Purchases are shown as positive numbers').check()
  await expect(card(names.a).getByText(/5 transactions, 2026-11-05 to 2026-11-07/)).toBeVisible()
  await card(names.a).getByLabel('Closing balance').fill('1043.64')
  await expect(card(names.a).getByText(/5 new, 0 already stored/)).toBeVisible()

  await page.getByRole('button', { name: 'Import all ready files' }).click()
  await expect(page.getByText(new RegExp(`${file(names.a)}: 5 new, 0 already stored`))).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(new RegExp(`${file(names.b)}: 2 new`))).toBeVisible()
  await expect(page.getByText(new RegExp(`${file(names.w)}: 2 new`))).toBeVisible()

  // The same statement again adds nothing and is recognised as a repeat.
  await page.getByRole('button', { name: 'Clear files' }).click().catch(() => undefined)
  await upload([[names.a, csvA]])
  await expect(page.getByText(/This exact file was imported before/)).toBeVisible()
  await expect(page.getByText(/0 new, 5 already stored/)).toBeVisible()

  // The transactions are in the ledger with the right sign and account.
  await page.getByRole('link', { name: 'Transactions' }).click()
  await page.getByLabel('Search description').fill('AMAZON UK')
  const row = page.getByRole('row', { name: new RegExp(`AMAZON UK.*${names.a}`) })
  await expect(row).toBeVisible()
  await expect(row.getByText('(£1,019.99)')).toBeVisible()

  // The card shows as a liability with the balance owed; then tidy up so test data does not stay in net worth.
  await page.getByRole('link', { name: 'Accounts' }).click()
  await expect(page.getByRole('listitem', { name: names.a })).toContainText('£1,043.64')
  for (const n of Object.values(names)) {
    const card = page.getByRole('listitem', { name: n })
    await card.getByRole('button').first().click()
    await card.getByRole('button', { name: `Edit ${n}` }).click()
    await card.getByRole('button', { name: 'Archive' }).click()
    await expect(card.getByRole('button', { name: 'Restore' })).toBeVisible()
  }
})

test('repayment schedule: a lump sum can be set for one month and reset', async ({ page }) => {
  await signIn(page)
  await page.goto('/student-loans?tab=schedule')
  await page.getByLabel('Only months with a lump sum').check()
  const first = page.getByLabel(/^Lump sum in \d{4}-05$/).first()
  const usual = await first.inputValue()
  const label = (await first.getAttribute('aria-label'))!
  const month = label.slice(-7)
  await first.fill('1234')
  await first.press('Enter')
  const reset = page.getByRole('button', { name: `Reset the lump sum in ${month}` })
  await expect(reset).toBeVisible()
  await page.reload()
  await page.getByLabel('Only months with a lump sum').check()
  await expect(page.getByLabel(label)).toHaveValue('1234')
  await reset.click()
  await expect(page.getByLabel(label)).toHaveValue(usual)
  await expect(reset).toHaveCount(0)
})

test('pensions: add one, change its value on Accounts', async ({ page }) => {
  await signIn(page)
  await page.goto('/pensions')
  const name = `Pension - e2e ${Date.now()}`
  await page.getByRole('button', { name: 'Add pension' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Current value', { exact: true }).fill('1000')
  await page.getByLabel('Years to retirement', { exact: true }).fill('10')
  await page.getByRole('button', { name: 'Add pension' }).last().click()
  await page.getByRole('tab', { name: 'Pots and contributions' }).click()
  await expect(page.getByRole('row', { name: new RegExp(name.replace('Pension - ', '')) })).toContainText('£1,000.00')
  // Values are changed on the Accounts page and flow through to here.
  await page.goto('/accounts')
  await page.getByRole('listitem', { name, exact: true }).getByRole('button').first().click()
  const balance = page.getByLabel(`New balance for ${name}`)
  await balance.fill('2500')
  await balance.press('Enter')
  await expect(balance).toHaveValue('')
  await page.goto('/pensions')
  await page.getByRole('tab', { name: 'Pots and contributions' }).click()
  await expect(page.getByRole('row', { name: new RegExp(name.replace('Pension - ', '')) })).toContainText('£2,500.00')
  // Tidy up: archiving the account takes it off the pensions list.
  await page.goto('/accounts')
  await page.getByRole('listitem', { name, exact: true }).getByRole('button').first().click()
  await page.getByRole('button', { name: `Edit ${name}` }).click()
  await page.getByRole('listitem', { name, exact: true }).getByRole('button', { name: 'Archive' }).click()
})

test('budget: actuals and forecast are labelled, and a forecast can be typed over and reset', async ({ page }) => {
  await signIn(page)
  await page.goto('/budget')
  await expect(page.getByRole('table', { name: 'Budget summary' })).toContainText('Full-year outlook')
  await page.getByLabel('Allow manual overrides').check() // typed figures are off by default
  const label = await page.getByRole('button', { name: /^Groceries \d{4}-\d{2} forecast: edit$/ }).last().getAttribute('aria-label')
  const cell = page.getByRole('button', { name: label! })
  const usual = await cell.innerText()
  await cell.click()
  await page.getByLabel(label!.replace(': edit', ''), { exact: true }).fill('4321')
  await page.keyboard.press('Enter')
  await expect(cell).toContainText('4,321')
  await page.reload()
  await expect(cell).toContainText('4,321')
  await cell.click()
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(cell).toHaveText(usual)
})
