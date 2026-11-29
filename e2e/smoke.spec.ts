import { expect, test } from '@playwright/test'

test('signed-out visitors see the sign-in page, not the app', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Household Finances' })).toBeVisible()
  await expect(page.getByLabel('Email')).toBeVisible()
  await expect(page.getByLabel('Password')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Email me a sign-in link instead' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
})

test('rejects an invalid email before calling the server', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Email').fill('not-an-email')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText('Enter a valid email address')).toBeVisible()
})
