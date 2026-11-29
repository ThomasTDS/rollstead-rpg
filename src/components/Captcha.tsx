import { useEffect, useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

interface TurnstileOptions {
  sitekey: string
  language?: string
  theme?: 'auto' | 'light' | 'dark'
  appearance?: 'always' | 'execute' | 'interaction-only'
  size?: 'normal' | 'flexible' | 'compact'
  callback: (token: string) => void
  'expired-callback': () => void
  'error-callback': () => void
}

interface Turnstile {
  render: (container: HTMLElement, options: TurnstileOptions) => string
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: Turnstile
  }
}

let scriptLoading: Promise<Turnstile> | null = null

function loadTurnstile(): Promise<Turnstile> {
  scriptLoading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT_URL
    script.async = true
    script.onload = () => {
      if (window.turnstile) resolve(window.turnstile)
      else reject(new Error('Turnstile did not load'))
    }
    script.onerror = () => {
      scriptLoading = null
      reject(new Error('Turnstile did not load'))
    }
    document.head.append(script)
  })
  return scriptLoading
}

/** The Cloudflare Turnstile site key of this build. Without one, the check is off. */
export const CAPTCHA_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY

interface CaptchaProps {
  /** A fresh token, or null when it expired or the check failed. */
  onToken: (token: string | null) => void
  onError: () => void
}

/**
 * Cloudflare Turnstile check, shown only when Cloudflare needs the person to act.
 * Each token is good for one request: remount it (change its key) after every use.
 */
export function Captcha({ onToken, onError }: CaptchaProps) {
  const { i18n } = useTranslation()
  const container = useRef<HTMLDivElement>(null)
  // Kept in refs so a new callback from the parent does not render a second widget
  const callbacks = useRef({ onToken, onError })
  useLayoutEffect(() => {
    callbacks.current = { onToken, onError }
  })
  const language = i18n.resolvedLanguage

  useEffect(() => {
    if (!CAPTCHA_SITE_KEY) return
    const sitekey = CAPTCHA_SITE_KEY
    let widgetId: string | null = null
    let active = true
    loadTurnstile()
      .then((turnstile) => {
        if (!active || !container.current) return
        widgetId = turnstile.render(container.current, {
          sitekey,
          language,
          theme: 'auto',
          appearance: 'interaction-only',
          size: 'flexible',
          callback: (token) => {
            callbacks.current.onToken(token)
          },
          'expired-callback': () => {
            callbacks.current.onToken(null)
          },
          'error-callback': () => {
            callbacks.current.onToken(null)
            callbacks.current.onError()
          },
        })
      })
      .catch(() => {
        if (active) callbacks.current.onError()
      })
    return () => {
      active = false
      if (widgetId) window.turnstile?.remove(widgetId)
    }
  }, [language])

  if (!CAPTCHA_SITE_KEY) return null
  return <div ref={container} data-testid="captcha" className="mt-4" />
}
