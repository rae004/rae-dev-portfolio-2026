import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

// The gate reads config.recaptcha at render time, so tests can flip these.
const envConfig = vi.hoisted(() => ({
  name: 'development',
  isLocal: false,
  isDevelopment: true,
  recaptcha: { enabled: true, threshold: 0.1 },
}))

vi.mock('../config/environment', () => ({
  config: envConfig,
  devLog: vi.fn(),
}))

vi.mock('../utils/recaptcha', () => ({
  fetchReCaptchaConfig: vi.fn(),
  verifyReCaptchaToken: vi.fn(),
  loadGoogleReCaptchaScript: vi.fn(),
  detectCurrentTheme: vi.fn(),
  removeBadgeElements: vi.fn(),
  createBadgeContainer: vi.fn(),
  executeReCaptcha: vi.fn(),
  setRecaptchaClientId: vi.fn(),
}))

import ReCaptchaGate from './ReCaptchaGate'
import {
  fetchReCaptchaConfig,
  verifyReCaptchaToken,
  loadGoogleReCaptchaScript,
  detectCurrentTheme,
  removeBadgeElements,
  createBadgeContainer,
  executeReCaptcha,
  setRecaptchaClientId,
  type ReCaptchaConfig,
} from '../utils/recaptcha'

const wpConfig: ReCaptchaConfig = {
  enabled: true,
  v3_configured: true,
  threshold: 0.5,
  badge_position: 'bottomleft',
  site_keys: { v3: 'site-key-v3' },
}

const grecaptcha = {
  ready: vi.fn((cb: () => void) => cb()),
  render: vi.fn(() => 7),
  reset: vi.fn(),
  execute: vi.fn(),
  getResponse: vi.fn(),
}

const interact = () => fireEvent.pointerDown(window)

// Google's script only loads after the visitor first interacts, so tests act
// as a visitor who already has unless they pass `interacted: false`.
const renderGate = ({ interacted = true } = {}) => {
  // retryDelay 0 keeps the gate's own `retry: 3` from slowing failure tests.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0, gcTime: 0 } },
  })
  const view = renderGateTree(queryClient)
  if (interacted) interact()
  return view
}

const renderGateTree = (queryClient: QueryClient) => {
  return render(
    <QueryClientProvider client={queryClient}>
      <ReCaptchaGate>
        <div>Portfolio app</div>
      </ReCaptchaGate>
    </QueryClientProvider>
  )
}

const expectAppVisible = () => expect(screen.getByText('Portfolio app')).toBeInTheDocument()
const expectBlocked = () => expect(screen.getByText('Access Denied')).toBeInTheDocument()

describe('ReCaptchaGate', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})

    envConfig.recaptcha.enabled = true
    envConfig.recaptcha.threshold = 0.1
    ;(window as unknown as { grecaptcha: typeof grecaptcha }).grecaptcha = grecaptcha

    vi.mocked(fetchReCaptchaConfig).mockResolvedValue(wpConfig)
    vi.mocked(loadGoogleReCaptchaScript).mockResolvedValue()
    vi.mocked(detectCurrentTheme).mockReturnValue('light')
    vi.mocked(createBadgeContainer).mockImplementation(() => {
      const container = document.createElement('div')
      document.body.appendChild(container)
      return container
    })
    vi.mocked(executeReCaptcha).mockResolvedValue('page-view-token')
    vi.mocked(verifyReCaptchaToken).mockResolvedValue({ success: true, score: 0.9 })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    document.documentElement.removeAttribute('data-theme')
  })

  describe('while configuration loads', () => {
    // Pages must not wait for this request before fetching their own content.
    it('renders the app straight away, without a spinner', () => {
      vi.mocked(fetchReCaptchaConfig).mockReturnValue(new Promise(() => {}))

      const { container } = renderGate()

      expect(screen.getByText('Portfolio app')).toBeInTheDocument()
      expect(container.querySelector('.loading-spinner')).not.toBeInTheDocument()
    })
  })

  describe('before the visitor interacts', () => {
    // Google's script is about 720 KB; it must stay out of the page load.
    it('loads the configuration but not the Google script', async () => {
      renderGate({ interacted: false })

      await waitFor(() => expect(fetchReCaptchaConfig).toHaveBeenCalled())
      // Give the resolved configuration time to reach the component.
      await new Promise(resolve => setTimeout(resolve, 50))
      expectAppVisible()
      expect(loadGoogleReCaptchaScript).not.toHaveBeenCalled()
      expect(verifyReCaptchaToken).not.toHaveBeenCalled()
    })

    it('loads the script and verifies on the first interaction', async () => {
      renderGate({ interacted: false })
      await waitFor(() => expect(fetchReCaptchaConfig).toHaveBeenCalled())
      await new Promise(resolve => setTimeout(resolve, 50))
      expect(loadGoogleReCaptchaScript).not.toHaveBeenCalled()

      fireEvent.scroll(window)

      await waitFor(() => expect(verifyReCaptchaToken).toHaveBeenCalledTimes(1))
      expect(loadGoogleReCaptchaScript).toHaveBeenCalledTimes(1)
    })

    it('still verifies when the interaction comes before the configuration', async () => {
      let resolveConfig: (value: ReCaptchaConfig) => void = () => {}
      vi.mocked(fetchReCaptchaConfig).mockReturnValue(
        new Promise(resolve => {
          resolveConfig = resolve
        })
      )
      renderGate()
      expect(loadGoogleReCaptchaScript).not.toHaveBeenCalled()

      resolveConfig(wpConfig)

      await waitFor(() => expect(verifyReCaptchaToken).toHaveBeenCalledTimes(1))
    })
  })

  describe('when reCAPTCHA is switched off', () => {
    it('renders the app without contacting WordPress when the environment disables it', () => {
      envConfig.recaptcha.enabled = false

      renderGate()

      expectAppVisible()
      expect(fetchReCaptchaConfig).not.toHaveBeenCalled()
      expect(loadGoogleReCaptchaScript).not.toHaveBeenCalled()
    })

    it('renders the app without loading Google scripts when WordPress disables it', async () => {
      vi.mocked(fetchReCaptchaConfig).mockResolvedValue({ ...wpConfig, enabled: false })

      renderGate()

      await waitFor(expectAppVisible)
      expect(loadGoogleReCaptchaScript).not.toHaveBeenCalled()
      expect(verifyReCaptchaToken).not.toHaveBeenCalled()
    })

    it('does not initialize when WordPress has no v3 site key', async () => {
      vi.mocked(fetchReCaptchaConfig).mockResolvedValue({
        ...wpConfig,
        v3_configured: false,
        site_keys: { v3: null },
      })

      renderGate()

      await waitFor(expectAppVisible)
      expect(loadGoogleReCaptchaScript).not.toHaveBeenCalled()
      expect(grecaptcha.render).not.toHaveBeenCalled()
    })
  })

  describe('page_view verification', () => {
    it('renders an invisible widget with the WordPress site key and badge position', async () => {
      renderGate()

      await waitFor(() => expect(grecaptcha.render).toHaveBeenCalled())
      expect(grecaptcha.render).toHaveBeenCalledWith(
        expect.any(HTMLElement),
        expect.objectContaining({
          sitekey: 'site-key-v3',
          size: 'invisible',
          badge: 'bottomleft',
          theme: 'light',
        })
      )
    })

    it('shares the widget clientId so the contact form can request tokens', async () => {
      renderGate()

      await waitFor(() => expect(setRecaptchaClientId).toHaveBeenCalledWith(7))
    })

    it('verifies a page_view token with WordPress and lets a high score through', async () => {
      renderGate()

      await waitFor(() =>
        expect(verifyReCaptchaToken).toHaveBeenCalledWith('page-view-token', 'page_view')
      )
      expect(executeReCaptcha).toHaveBeenCalledWith(7, 'page_view')
      expectAppVisible()
      expect(screen.queryByText('Access Denied')).not.toBeInTheDocument()
    })

    it('verifies only once per mount', async () => {
      renderGate()

      await waitFor(() => expect(verifyReCaptchaToken).toHaveBeenCalled())
      // Give any stray re-verification a chance to fire before counting.
      await new Promise(resolve => setTimeout(resolve, 20))

      expect(verifyReCaptchaToken).toHaveBeenCalledTimes(1)
    })

    it('replaces the app with the blocked page when the score is below the threshold', async () => {
      vi.mocked(verifyReCaptchaToken).mockResolvedValue({ success: true, score: 0.2 })

      renderGate()

      await waitFor(expectBlocked)
      expect(screen.queryByText('Portfolio app')).not.toBeInTheDocument()
    })

    it('allows a score exactly at the threshold', async () => {
      vi.mocked(verifyReCaptchaToken).mockResolvedValue({ success: true, score: 0.5 })

      renderGate()

      await waitFor(() => expect(verifyReCaptchaToken).toHaveBeenCalled())
      expectAppVisible()
      expect(screen.queryByText('Access Denied')).not.toBeInTheDocument()
    })

    it('enforces the WordPress threshold rather than the looser environment default', async () => {
      // 0.4 passes the 0.1 environment default but fails the 0.5 set in WordPress.
      vi.mocked(verifyReCaptchaToken).mockResolvedValue({ success: true, score: 0.4 })

      renderGate()

      await waitFor(expectBlocked)
    })

    it('blocks a score of 0', async () => {
      vi.mocked(verifyReCaptchaToken).mockResolvedValue({ success: true, score: 0 })

      renderGate()

      await waitFor(expectBlocked)
    })
  })

  describe('graceful degradation (fails open)', () => {
    it('renders the app when the WordPress config request keeps failing', async () => {
      vi.mocked(fetchReCaptchaConfig).mockRejectedValue(new Error('WordPress is down'))

      renderGate()

      // first try + 3 retries
      await waitFor(() => expect(fetchReCaptchaConfig).toHaveBeenCalledTimes(4))
      expectAppVisible()
      expect(loadGoogleReCaptchaScript).not.toHaveBeenCalled()
    })

    it('renders the app when the Google script cannot load', async () => {
      vi.mocked(loadGoogleReCaptchaScript).mockRejectedValue(new Error('blocked'))

      renderGate()

      await waitFor(() => expect(loadGoogleReCaptchaScript).toHaveBeenCalled())
      await waitFor(expectAppVisible)
      expect(verifyReCaptchaToken).not.toHaveBeenCalled()
    })

    it('renders the app when no token can be generated', async () => {
      vi.mocked(executeReCaptcha).mockResolvedValue(null)

      renderGate()

      await waitFor(() => expect(executeReCaptcha).toHaveBeenCalled())
      expectAppVisible()
      expect(verifyReCaptchaToken).not.toHaveBeenCalled()
    })

    it('renders the app when the verify request fails', async () => {
      vi.mocked(verifyReCaptchaToken).mockRejectedValue(new Error('500'))

      renderGate()

      await waitFor(() => expect(verifyReCaptchaToken).toHaveBeenCalled())
      expectAppVisible()
      expect(screen.queryByText('Access Denied')).not.toBeInTheDocument()
    })

    it('renders the app when WordPress reports the verification as unsuccessful', async () => {
      vi.mocked(verifyReCaptchaToken).mockResolvedValue({
        success: false,
        message: 'timeout-or-duplicate',
      })

      renderGate()

      await waitFor(() => expect(verifyReCaptchaToken).toHaveBeenCalled())
      expectAppVisible()
      expect(screen.queryByText('Access Denied')).not.toBeInTheDocument()
    })
  })

  describe('badge theming', () => {
    it('renders the badge in the theme active at load', async () => {
      vi.mocked(detectCurrentTheme).mockReturnValue('dark')

      renderGate()

      await waitFor(() => expect(grecaptcha.render).toHaveBeenCalled())
      expect(grecaptcha.render).toHaveBeenCalledWith(
        expect.any(HTMLElement),
        expect.objectContaining({ theme: 'dark' })
      )
    })

    it('re-renders the badge when the DaisyUI theme switches from light to dark', async () => {
      renderGate()
      await waitFor(() => expect(verifyReCaptchaToken).toHaveBeenCalled())
      expect(grecaptcha.render).toHaveBeenCalledTimes(1)

      vi.mocked(detectCurrentTheme).mockReturnValue('dark')
      document.documentElement.setAttribute('data-theme', 'dracula')

      await waitFor(() => expect(grecaptcha.render).toHaveBeenCalledTimes(2))
      expect(grecaptcha.render).toHaveBeenLastCalledWith(
        expect.any(HTMLElement),
        expect.objectContaining({ theme: 'dark' })
      )
    })

    it('resets the old widget and shares the new clientId after a theme switch', async () => {
      renderGate()
      await waitFor(() => expect(verifyReCaptchaToken).toHaveBeenCalled())
      const firstContainer = vi.mocked(createBadgeContainer).mock.results[0].value as HTMLElement

      grecaptcha.render.mockReturnValueOnce(12)
      vi.mocked(detectCurrentTheme).mockReturnValue('dark')
      document.documentElement.setAttribute('data-theme', 'dracula')

      await waitFor(() => expect(setRecaptchaClientId).toHaveBeenLastCalledWith(12))
      expect(grecaptcha.reset).toHaveBeenCalledWith(7)
      expect(removeBadgeElements).toHaveBeenCalled()
      expect(firstContainer.isConnected).toBe(false)
      expect(grecaptcha.render).toHaveBeenLastCalledWith(
        expect.any(HTMLElement),
        expect.objectContaining({ sitekey: 'site-key-v3', size: 'invisible', badge: 'bottomleft' })
      )
    })

    it('follows the theme back from dark to light', async () => {
      renderGate()
      await waitFor(() => expect(verifyReCaptchaToken).toHaveBeenCalled())

      vi.mocked(detectCurrentTheme).mockReturnValue('dark')
      document.documentElement.setAttribute('data-theme', 'dracula')
      await waitFor(() => expect(grecaptcha.render).toHaveBeenCalledTimes(2))

      vi.mocked(detectCurrentTheme).mockReturnValue('light')
      document.documentElement.setAttribute('data-theme', 'cupcake')

      await waitFor(() => expect(grecaptcha.render).toHaveBeenCalledTimes(3))
      expect(grecaptcha.render).toHaveBeenLastCalledWith(
        expect.any(HTMLElement),
        expect.objectContaining({ theme: 'light' })
      )
    })

    it('leaves the badge alone when switching between two themes of the same shade', async () => {
      renderGate()
      await waitFor(() => expect(verifyReCaptchaToken).toHaveBeenCalled())

      // detectCurrentTheme still reports light for both.
      document.documentElement.setAttribute('data-theme', 'cupcake')
      document.documentElement.setAttribute('data-theme', 'corporate')
      await new Promise(resolve => setTimeout(resolve, 20))

      expect(grecaptcha.render).toHaveBeenCalledTimes(1)
      expect(grecaptcha.reset).not.toHaveBeenCalled()
    })

    it('does not re-verify the visitor when only the theme changes', async () => {
      renderGate()
      await waitFor(() => expect(verifyReCaptchaToken).toHaveBeenCalled())

      vi.mocked(detectCurrentTheme).mockReturnValue('dark')
      document.documentElement.setAttribute('data-theme', 'dracula')
      await waitFor(() => expect(grecaptcha.render).toHaveBeenCalledTimes(2))
      await new Promise(resolve => setTimeout(resolve, 20))

      expect(verifyReCaptchaToken).toHaveBeenCalledTimes(1)
      expectAppVisible()
    })

    it('keeps the app usable if re-rendering the badge throws', async () => {
      renderGate()
      await waitFor(() => expect(verifyReCaptchaToken).toHaveBeenCalled())

      grecaptcha.reset.mockImplementationOnce(() => {
        throw new Error('widget gone')
      })
      vi.mocked(detectCurrentTheme).mockReturnValue('dark')
      document.documentElement.setAttribute('data-theme', 'dracula')
      await new Promise(resolve => setTimeout(resolve, 20))

      expectAppVisible()
      expect(grecaptcha.render).toHaveBeenCalledTimes(1)
    })
  })

  describe('cleanup', () => {
    it('removes the badge container and the global onload hook on unmount', async () => {
      window.initReCaptcha = () => {}
      const { unmount } = renderGate()
      await waitFor(() => expect(grecaptcha.render).toHaveBeenCalled())
      const container = vi.mocked(createBadgeContainer).mock.results[0].value as HTMLElement
      expect(container.isConnected).toBe(true)

      unmount()

      expect(container.isConnected).toBe(false)
      expect(window.initReCaptcha).toBeUndefined()
    })
  })
})
