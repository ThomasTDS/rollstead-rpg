import {
  expect,
  test as base,
  type APIRequestContext,
  type PlaywrightWorkerArgs,
} from '@playwright/test'
import { z } from 'zod'
import {
  readLoginEmail,
  resolveSupabaseConfig,
  uniqueEmail,
  type SupabaseConfig,
} from '../support/local-supabase'

const verifySchema = z.object({
  access_token: z.string().min(1),
  user: z.object({ id: z.uuid() }),
})

/**
 * Token of Cloudflare's Turnstile test keys. The local Supabase checks it against the test
 * secret in supabase/config.toml, which accepts it; a real secret would refuse it.
 */
export const CAPTCHA_TEST_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX'

/** Body of a login code request, with the anti-bot token the API now requires. */
export function codeRequest(email: string) {
  return { email, gotrue_meta_security: { captcha_token: CAPTCHA_TEST_TOKEN } }
}

export interface SignedInUser {
  id: string
  api: APIRequestContext
}

export async function createTable({ api }: SignedInUser, name: string) {
  const response = await api.post('rpc/create_table', { data: { table_name: name } })
  expect(response.status()).toBe(200)
  return z.uuid().parse(await response.json())
}

/** Seats the player through a fresh invite, which cancels any previous one. */
export async function joinTable(master: SignedInUser, player: SignedInUser, tableId: string) {
  const invite = await master.api.post('rpc/create_invite', { data: { target_table: tableId } })
  const token = z.string().parse(await invite.json())
  const joined = await player.api.post('rpc/join_table', { data: { invite_token: token } })
  expect(joined.status()).toBe(200)
}

interface ApiFixtures {
  anonApi: APIRequestContext
  authApi: APIRequestContext
  /** Creates a new account through the real email flow and returns its API client. */
  signIn: () => Promise<SignedInUser>
  /** Same as signIn, with the display name already chosen. */
  signInAs: (displayName: string) => Promise<SignedInUser>
}

interface ApiWorkerFixtures {
  supabaseConfig: SupabaseConfig
}

function newContext(
  playwright: PlaywrightWorkerArgs['playwright'],
  { url, anonKey }: SupabaseConfig,
  path: string,
  token = anonKey,
) {
  return playwright.request.newContext({
    baseURL: `${url}/${path}/`,
    extraHTTPHeaders: { apikey: anonKey, Authorization: `Bearer ${token}` },
  })
}

export const test = base.extend<ApiFixtures, ApiWorkerFixtures>({
  supabaseConfig: [
    // eslint-disable-next-line no-empty-pattern -- Playwright requires an object pattern here
    async ({}, use) => {
      await use(resolveSupabaseConfig())
    },
    { scope: 'worker' },
  ],

  anonApi: async ({ playwright, supabaseConfig }, use) => {
    const context = await newContext(playwright, supabaseConfig, 'rest/v1')
    await use(context)
    await context.dispose()
  },

  authApi: async ({ playwright, supabaseConfig }, use) => {
    const context = await newContext(playwright, supabaseConfig, 'auth/v1')
    await use(context)
    await context.dispose()
  },

  signIn: async ({ playwright, supabaseConfig, authApi }, use) => {
    const contexts: APIRequestContext[] = []

    await use(async () => {
      const email = uniqueEmail()
      await authApi.post('otp', { data: codeRequest(email) })
      const { code } = await readLoginEmail(supabaseConfig.mailpitUrl, email)
      const response = await authApi.post('verify', { data: { type: 'email', email, token: code } })
      const { access_token: token, user } = verifySchema.parse(await response.json())

      const api = await newContext(playwright, supabaseConfig, 'rest/v1', token)
      contexts.push(api)
      return { id: user.id, api }
    })

    await Promise.all(contexts.map((context) => context.dispose()))
  },

  signInAs: async ({ signIn }, use) => {
    await use(async (displayName) => {
      const user = await signIn()
      await user.api.post('profiles', { data: { id: user.id, display_name: displayName } })
      return user
    })
  },
})

export { expect }
