import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  setRecaptchaClientId,
  getRecaptchaClientId,
  fetchReCaptchaConfig,
  verifyReCaptchaToken,
  loadGoogleReCaptchaScript,
  detectCurrentTheme,
  removeBadgeElements,
  createBadgeContainer,
  executeReCaptcha,
} from './recaptcha'

type GrecaptchaStub = Partial<Window['grecaptcha']>

const setGrecaptcha = (stub: GrecaptchaStub | undefined) => {
  ;(window as unknown as { grecaptcha: GrecaptchaStub | undefined }).grecaptcha = stub
}

beforeEach(() => {
  // The utilities log every step; keep test output readable.
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  setGrecaptcha(undefined)
  delete window.initReCaptcha
  document.head.querySelectorAll('script[src*="recaptcha"]').forEach(el => el.remove())
  document.body.innerHTML = ''
  document.documentElement.removeAttribute('data-theme')
})

describe('recaptcha clientId module cache', () => {
  beforeEach(() => {
    // Reset module state between tests so each starts from a known baseline.
    setRecaptchaClientId(null)
  })

  it('returns null before anything is set', () => {
    expect(getRecaptchaClientId()).toBeNull()
  })

  it('stores and returns a numeric clientId', () => {
    setRecaptchaClientId(7)
    expect(getRecaptchaClientId()).toBe(7)
  })

  it('handles clientId 0 (a valid Google reCAPTCHA clientId) — not coerced to null', () => {
    setRecaptchaClientId(0)
    expect(getRecaptchaClientId()).toBe(0)
  })

  it('can be reset back to null', () => {
    setRecaptchaClientId(42)
    setRecaptchaClientId(null)
    expect(getRecaptchaClientId()).toBeNull()
  })

  it('overwrites a prior value on second set', () => {
    setRecaptchaClientId(1)
    setRecaptchaClientId(2)
    expect(getRecaptchaClientId()).toBe(2)
  })
})

describe('fetchReCaptchaConfig', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('reads the status endpoint and returns the WordPress config', async () => {
    const wpConfig = {
      enabled: true,
      v3_configured: true,
      threshold: 0.5,
      badge_position: 'bottomright',
      site_keys: { v3: 'site-key' },
    }
    vi.mocked(globalThis.fetch).mockResolvedValue(new Response(JSON.stringify(wpConfig)))

    await expect(fetchReCaptchaConfig()).resolves.toEqual(wpConfig)
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/\?rest_route=\/wp\/v2\/recaptcha\/status$/)
    )
  })

  it('throws with the HTTP status when the endpoint fails', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(new Response('nope', { status: 503 }))

    await expect(fetchReCaptchaConfig()).rejects.toThrow(/503/)
  })
})

describe('verifyReCaptchaToken', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('POSTs the token and action as JSON to the verify endpoint', async () => {
    const result = { success: true, score: 0.9 }
    vi.mocked(globalThis.fetch).mockResolvedValue(new Response(JSON.stringify(result)))

    await expect(verifyReCaptchaToken('tok-123', 'page_view')).resolves.toEqual(result)

    const [url, init] = vi.mocked(globalThis.fetch).mock.calls[0]
    expect(url).toMatch(/\/\?rest_route=\/wp\/v2\/recaptcha\/verify$/)
    expect(init).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    })
    expect(JSON.parse(init?.body as string)).toEqual({ token: 'tok-123', action: 'page_view' })
  })

  it('throws the WordPress error message when verification is rejected', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(JSON.stringify({ message: 'Invalid token' }), { status: 400 })
    )

    await expect(verifyReCaptchaToken('bad', 'page_view')).rejects.toThrow('Invalid token')
  })

  it('throws a status-based message when the error body is not JSON', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(new Response('<html>', { status: 500 }))

    await expect(verifyReCaptchaToken('tok', 'page_view')).rejects.toThrow(
      'Verification failed: 500'
    )
  })
})

describe('loadGoogleReCaptchaScript', () => {
  const findScript = () =>
    document.head.querySelector<HTMLScriptElement>('script[src*="recaptcha/api.js"]')

  it('resolves without adding a script when grecaptcha is already loaded', async () => {
    setGrecaptcha({})

    await expect(loadGoogleReCaptchaScript()).resolves.toBeUndefined()
    expect(findScript()).toBeNull()
  })

  it('injects the explicit-render script and resolves once Google calls the onload hook', async () => {
    const loading = loadGoogleReCaptchaScript()

    const script = findScript()
    expect(script).not.toBeNull()
    expect(script?.src).toContain('render=explicit')
    expect(script?.src).toContain('onload=initReCaptcha')
    expect(script?.async).toBe(true)

    window.initReCaptcha?.()
    await expect(loading).resolves.toBeUndefined()
  })

  it('rejects when the script fails to load (blocked by an ad blocker, offline, …)', async () => {
    const loading = loadGoogleReCaptchaScript()

    findScript()?.onerror?.(new Event('error'))

    await expect(loading).rejects.toThrow(/failed to load/i)
  })
})

describe('detectCurrentTheme', () => {
  it.each([
    'dark',
    'night',
    'forest',
    'black',
    'luxury',
    'dracula',
    'synthwave',
    'halloween',
    'coffee',
    'dim',
    'sunset',
    'business',
    'cyberpunk',
  ])('maps the %s DaisyUI theme to the dark badge', theme => {
    document.documentElement.setAttribute('data-theme', theme)

    expect(detectCurrentTheme()).toBe('dark')
  })

  it.each(['light', 'cupcake', 'corporate', 'retro', 'nord'])(
    'maps the %s DaisyUI theme to the light badge',
    theme => {
      document.documentElement.setAttribute('data-theme', theme)

      expect(detectCurrentTheme()).toBe('light')
    }
  )

  it('defaults to light when no theme is set', () => {
    expect(detectCurrentTheme()).toBe('light')
  })
})

describe('badge DOM helpers', () => {
  it('removeBadgeElements strips badges and reCAPTCHA iframes but nothing else', () => {
    document.body.innerHTML = `
      <div class="grecaptcha-badge"></div>
      <div class="grecaptcha-badge"></div>
      <iframe src="https://www.google.com/recaptcha/api2/anchor"></iframe>
      <iframe src="https://www.youtube.com/embed/abc"></iframe>
      <main id="app">content</main>
    `

    removeBadgeElements()

    expect(document.querySelectorAll('.grecaptcha-badge')).toHaveLength(0)
    expect(document.querySelectorAll('iframe')).toHaveLength(1)
    expect(document.querySelector('iframe')?.src).toContain('youtube.com')
    expect(document.getElementById('app')).not.toBeNull()
  })

  it('removeBadgeElements is a no-op when there is nothing to remove', () => {
    document.body.innerHTML = '<main id="app"></main>'

    expect(() => removeBadgeElements()).not.toThrow()
    expect(document.getElementById('app')).not.toBeNull()
  })

  it('createBadgeContainer appends a fixed-position container to the body', () => {
    const container = createBadgeContainer()

    expect(container.id).toBe('recaptcha-badge-container')
    expect(container.parentNode).toBe(document.body)
    expect(container.style.position).toBe('fixed')
  })
})

describe('executeReCaptcha', () => {
  it('resolves null when grecaptcha is not loaded', async () => {
    await expect(executeReCaptcha(0, 'page_view')).resolves.toBeNull()
  })

  it('executes against the widget clientId and returns the token', async () => {
    const execute = vi.fn().mockResolvedValue('token-abc')
    setGrecaptcha({ ready: cb => cb(), execute })

    await expect(executeReCaptcha(0, 'contact_form')).resolves.toBe('token-abc')
    expect(execute).toHaveBeenCalledWith(0, { action: 'contact_form' })
  })

  it('resolves null instead of throwing when Google rejects the execution', async () => {
    const execute = vi.fn().mockRejectedValue(new Error('invalid site key'))
    setGrecaptcha({ ready: cb => cb(), execute })

    await expect(executeReCaptcha(3, 'page_view')).resolves.toBeNull()
  })
})
