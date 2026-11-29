import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { InvitePage } from './pages/invite.page'

const GENERIC_ERROR = 'Algo deu errado. Tente de novo.'

/** Answers writes to game_tables as the database does when row level security refuses. */
async function refuseTableWrites(page: Page, method: 'PATCH' | 'DELETE') {
  await page.route('**/rest/v1/game_tables*', (route) =>
    route.request().method() === method ? route.fulfill({ json: [] }) : route.fallback(),
  )
}

test.describe('Failures', () => {
  test('a table that cannot be loaded is not called missing', async ({
    signUp,
    tablesPage,
    tablePage,
    page,
  }) => {
    await signUp(page, 'Ana')
    await tablesPage.createTable('A Mina Perdida')
    await expect(tablePage.manageTitle).toBeVisible()

    await page.route('**/rest/v1/rpc/list_my_tables*', (route) => route.abort())
    await page.reload()

    await expect(page.getByRole('heading', { level: 1, name: GENERIC_ERROR })).toBeVisible()
    await expect(tablePage.notFound).toHaveCount(0)
  })

  test('an invite that cannot be checked is not called invalid', async ({ signUp, page }) => {
    await signUp(page, 'Bia')
    await page.route('**/rest/v1/rpc/get_invite', (route) => route.abort())

    await page.goto('/convite/link-que-nao-deu-para-conferir')

    await expect(page.getByRole('heading', { level: 1, name: GENERIC_ERROR })).toBeVisible()
    await expect(new InvitePage(page).invalidTitle).toHaveCount(0)
  })

  test('an invite status that cannot be read offers no button that could replace it', async ({
    signUp,
    tablesPage,
    tablePage,
    page,
  }) => {
    await signUp(page, 'Ana')
    await tablesPage.createTable('A Mina Perdida')
    await expect(tablePage.manageTitle).toBeVisible()

    await page.route('**/rest/v1/table_invites*', (route) => route.abort())
    await page.reload()

    // supabase-js retries a failed read 3 times (1, 2 and 4 seconds) before giving up
    await expect(page.getByRole('alert').filter({ hasText: GENERIC_ERROR })).toBeVisible({
      timeout: 15_000,
    })
    await expect(tablePage.generateButton).toHaveCount(0)
    await expect(page.getByText('Nenhum link de convite ativo.')).toHaveCount(0)
  })

  test('a copy blocked by the browser says so, and the link stays on screen', async ({
    signUp,
    tablesPage,
    tablePage,
    page,
  }) => {
    await signUp(page, 'Ana')
    await tablesPage.createTable('A Mina Perdida')
    await tablePage.generateButton.click()
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'))
    })

    await tablePage.copyButton.click()

    await expect(page.getByRole('alert')).toHaveText(
      'Não deu para copiar. Selecione o link acima e copie à mão.',
    )
    await expect(tablePage.linkInput).toBeVisible()
    await expect(page.getByRole('button', { name: 'Copiado!' })).toHaveCount(0)
  })

  test('a rename refused by the database is not shown as done', async ({
    signUp,
    tablesPage,
    tablePage,
    page,
  }) => {
    await signUp(page, 'Ana')
    await tablesPage.createTable('A Mina Perdida')
    await refuseTableWrites(page, 'PATCH')

    await tablePage.rename('Outro nome')

    await expect(page.getByRole('alert').filter({ hasText: GENERIC_ERROR })).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'Nome alterado.' })).toHaveCount(0)
    await expect(tablePage.title('A Mina Perdida')).toBeVisible()
  })

  test('a deletion refused by the database keeps the master on the table', async ({
    signUp,
    tablesPage,
    tablePage,
    page,
  }) => {
    await signUp(page, 'Ana')
    await tablesPage.createTable('A Mina Perdida')
    await refuseTableWrites(page, 'DELETE')

    await tablePage.deleteTable('A Mina Perdida')

    await expect(page.getByRole('alert').filter({ hasText: GENERIC_ERROR })).toBeVisible()
    await expect(tablePage.title('A Mina Perdida')).toBeVisible()
  })

  test('a master at the table limit is told so', async ({ signUp, tablesPage, page }) => {
    await signUp(page, 'Ana')
    // The database refuses the 51st table with this error (create_table, DEC-041)
    await page.route('**/rest/v1/rpc/create_table', (route) =>
      route.fulfill({ status: 400, json: { code: 'P0001', message: 'table_limit' } }),
    )

    await tablesPage.createTable('Mesa 51')

    await expect(page.getByRole('alert')).toHaveText(
      'Você chegou ao limite de 50 mesas como mestre. Exclua uma para criar outra.',
    )
  })
})
