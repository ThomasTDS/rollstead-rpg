import { expect, test } from './fixtures'

const production = process.env.PLAYWRIGHT_BASE_URL === 'https://rollstead.com.br'

test.describe('Login protection', () => {
  test(
    'production refuses code requests without the anti-bot check',
    { tag: '@smoke' },
    async ({ request }) => {
      test.skip(!production, 'The CAPTCHA secret exists only in the production project')

      // An invalid address: even if the check were off, no email would be sent
      const response = await request.post('https://tfvnmafqramhmmbhmsvb.supabase.co/auth/v1/otp', {
        headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY ?? '' },
        data: { email: 'not-an-email' },
      })

      expect(response.status()).toBe(400)
      expect(await response.json()).toMatchObject({ error_code: 'captcha_failed' })
    },
  )

  test('the check sits above the send button', async ({ loginPage, page }) => {
    test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'Runs against the local build')

    await loginPage.goto()
    const send = page.getByRole('button', { name: 'Enviar' })
    await expect(send).toBeEnabled()
    // The widget is usually invisible, so its place in the page is what can be checked
    const checkBeforeButton = await send.evaluate((button) => {
      const check = document.querySelector('[data-testid="captcha"]')
      return Boolean(
        check && check.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
      )
    })

    expect(checkBeforeButton).toBe(true)
  })
})
