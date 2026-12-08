/**
 * reCAPTCHA Gate Component
 *
 * A simple component that wraps the entire application with reCAPTCHA protection.
 * This replaces the complex Provider/Context/Hook architecture with a single component
 * that handles all site-wide reCAPTCHA functionality.
 *
 * Key Features:
 * - Loads WordPress reCAPTCHA configuration (the app renders meanwhile)
 * - Loads Google's script (about 720 KB) only once the visitor first interacts
 * - Executes single page_view verification with 5-minute cache
 * - Blocks users with low scores by rendering BlockedPage
 * - Provides dynamic theme switching for reCAPTCHA badge
 * - Uses explicit rendering for full control over badge appearance
 *
 * Architecture Decision:
 * Instead of complex state management across multiple hooks and providers,
 * this component encapsulates all protection logic in one place. It either
 * renders the blocked page or the children (entire app).
 *
 * @package RAE_Portfolio
 * @since 2.0.0 (Fresh implementation)
 */

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { config } from '../config/environment'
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
  type ThemeType,
  type BadgePosition,
} from '../utils/recaptcha'
import BlockedPage from '../pages/BlockedPage'
import { useFirstInteraction } from '../hooks/useFirstInteraction'

interface ReCaptchaGateProps {
  children: React.ReactNode
  /**
   * Cache duration in minutes for page_view verification
   * Default: 5 minutes
   */
  cacheDuration?: number
}

interface VerificationCache {
  score: number
  timestamp: Date
  isValid: boolean
}

/**
 * reCAPTCHA Gate Component
 *
 * Protects the entire application with reCAPTCHA verification.
 * Either renders the children (app) or the blocked page based on user score.
 */
const ReCaptchaGate: React.FC<ReCaptchaGateProps> = ({ children, cacheDuration = 5 }) => {
  // State for reCAPTCHA functionality
  const [isInitialized, setIsInitialized] = useState(false)
  const [clientId, setClientId] = useState<number | null>(null)
  const [verification, setVerification] = useState<VerificationCache | null>(null)
  const [isBlocked, setIsBlocked] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Google's script is heavy and nothing needs it before the visitor acts:
  // the score check and the contact form both follow an interaction.
  const hasInteracted = useFirstInteraction()

  // Refs for cleanup and monitoring
  const containerRef = useRef<HTMLElement | null>(null)
  const themeObserverRef = useRef<MutationObserver | null>(null)
  // Read by the theme observer, whose callback outlives any single render
  const currentThemeRef = useRef<ThemeType>('light')
  const widgetRef = useRef<{ clientId: number; sitekey: string; badge: BadgePosition } | null>(null)

  /**
   * Load WordPress reCAPTCHA configuration
   */
  const { data: wpConfig, error: configError } = useQuery({
    queryKey: ['recaptcha-config'],
    queryFn: fetchReCaptchaConfig,
    enabled: config.recaptcha.enabled,
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
    refetchOnWindowFocus: false,
    retry: 3,
  })

  /**
   * Check if verification cache is still valid
   */
  const isCacheValid = useCallback(
    (cache: VerificationCache | null): boolean => {
      if (!cache) return false

      const expirationTime = new Date(cache.timestamp)
      expirationTime.setMinutes(expirationTime.getMinutes() + cacheDuration)

      return new Date() < expirationTime
    },
    [cacheDuration]
  )

  /**
   * Get threshold from WordPress config with environment fallback
   */
  const getThreshold = useCallback((wpConfig: ReCaptchaConfig | undefined): number => {
    return wpConfig?.threshold ?? config.recaptcha.threshold
  }, [])

  /**
   * Re-render reCAPTCHA badge with new theme
   *
   * Called from the theme MutationObserver, which outlives the render that
   * created it, so everything it needs is read from refs rather than from
   * state captured in a closure.
   */
  const rerenderBadgeWithNewTheme = useCallback((newTheme: ThemeType): void => {
    const widget = widgetRef.current
    if (!widget) {
      return
    }

    try {
      // Reset the current widget
      window.grecaptcha.reset(widget.clientId)

      // Remove existing badge elements to force fresh render
      removeBadgeElements()

      // Remove and recreate container
      if (containerRef.current?.parentNode) {
        containerRef.current.parentNode.removeChild(containerRef.current)
      }
      containerRef.current = createBadgeContainer()

      console.log('[reCAPTCHA] Re-rendering badge with new theme:', newTheme)

      // Re-render with new theme
      const newClientId = window.grecaptcha.render(containerRef.current, {
        sitekey: widget.sitekey,
        size: 'invisible',
        badge: widget.badge,
        theme: newTheme,
      })

      widgetRef.current = { ...widget, clientId: newClientId }
      setClientId(newClientId)
      setRecaptchaClientId(newClientId)
      console.log('[reCAPTCHA] Badge re-rendered with clientId:', newClientId, 'theme:', newTheme)
    } catch (error) {
      console.error('[reCAPTCHA] Failed to re-render badge with new theme:', error)
    }
  }, [])

  /**
   * Start monitoring for theme changes
   */
  const startThemeMonitoring = useCallback((): void => {
    if (themeObserverRef.current) {
      return // Already monitoring
    }

    themeObserverRef.current = new MutationObserver(mutations => {
      mutations.forEach(mutation => {
        if (mutation.type === 'attributes' && mutation.attributeName === 'data-theme') {
          const newTheme = detectCurrentTheme()
          if (newTheme !== currentThemeRef.current) {
            console.log(
              '[reCAPTCHA] Theme change detected:',
              currentThemeRef.current,
              '→',
              newTheme
            )
            currentThemeRef.current = newTheme
            rerenderBadgeWithNewTheme(newTheme)
          }
        }
      })
    })

    // Start observing the html element for data-theme changes
    themeObserverRef.current.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })

    console.log('[reCAPTCHA] Started monitoring theme changes')
  }, [rerenderBadgeWithNewTheme])

  /**
   * Initialize reCAPTCHA service
   */
  const initializeReCaptcha = useCallback(async (): Promise<void> => {
    if (!wpConfig?.enabled || !wpConfig?.site_keys?.v3) {
      console.log('[reCAPTCHA] Service disabled or not configured')
      return
    }

    try {
      // Load Google scripts
      await loadGoogleReCaptchaScript()

      // Wait for grecaptcha to be ready
      await new Promise<void>(resolve => {
        window.grecaptcha.ready(() => resolve())
      })

      // Create container and render widget
      containerRef.current = createBadgeContainer()
      const theme = detectCurrentTheme()
      currentThemeRef.current = theme

      console.log('[reCAPTCHA] Rendering widget with theme:', theme)

      const sitekey = wpConfig.site_keys.v3
      const badge = wpConfig.badge_position || 'bottomright'
      const newClientId = window.grecaptcha.render(containerRef.current, {
        sitekey,
        size: 'invisible',
        badge,
        theme: theme,
      })

      widgetRef.current = { clientId: newClientId, sitekey, badge }
      setClientId(newClientId)
      setRecaptchaClientId(newClientId)
      setIsInitialized(true)

      // Start monitoring theme changes
      startThemeMonitoring()

      console.log('[reCAPTCHA] Initialization complete, clientId:', newClientId)
    } catch (error) {
      console.error('[reCAPTCHA] Initialization failed:', error)
      setError('Failed to initialize reCAPTCHA service')
    }
  }, [wpConfig, startThemeMonitoring])

  /**
   * Execute page_view verification
   */
  const executeVerification = useCallback(async (): Promise<void> => {
    if (!isInitialized || clientId === null || !wpConfig) {
      return
    }

    // Check if cache is still valid
    if (verification && isCacheValid(verification)) {
      console.log('[reCAPTCHA] Using cached verification, score:', verification.score)
      return
    }

    try {
      console.log('[reCAPTCHA] Executing page_view verification')

      // Execute reCAPTCHA v3
      const token = await executeReCaptcha(clientId, 'page_view')
      if (!token) {
        throw new Error('Failed to generate reCAPTCHA token')
      }

      // Verify with WordPress
      const result = await verifyReCaptchaToken(token, 'page_view')
      console.log('[reCAPTCHA] Verification result:', result)

      if (result.success && result.score !== undefined) {
        const newVerification: VerificationCache = {
          score: result.score,
          timestamp: new Date(),
          isValid: true,
        }

        setVerification(newVerification)

        // Check if user should be blocked
        const threshold = getThreshold(wpConfig)
        if (result.score < threshold) {
          console.log(
            '[reCAPTCHA] Blocking user - score below threshold:',
            result.score,
            '<',
            threshold
          )
          setIsBlocked(true)
        } else {
          console.log(
            '[reCAPTCHA] User verified - allowing access, score:',
            result.score,
            '>=',
            threshold
          )
          setIsBlocked(false)
        }
      } else {
        throw new Error(result.message || 'Verification failed')
      }
    } catch (error) {
      console.error('[reCAPTCHA] Verification failed:', error)
      setError('reCAPTCHA verification failed')
    }
  }, [isInitialized, clientId, wpConfig, verification, isCacheValid, getThreshold])

  /**
   * Initialize once config has loaded and the visitor has interacted
   */
  useEffect(() => {
    if (wpConfig && hasInteracted && !isInitialized) {
      initializeReCaptcha()
    }
  }, [wpConfig, hasInteracted, isInitialized, initializeReCaptcha])

  /**
   * Execute verification after initialization
   */
  useEffect(() => {
    if (isInitialized && !verification) {
      executeVerification()
    }
  }, [isInitialized, verification, executeVerification])

  /**
   * Handle configuration errors
   */
  useEffect(() => {
    if (configError) {
      setError('Failed to load reCAPTCHA configuration')
    }
  }, [configError])

  /**
   * Cleanup on unmount
   */
  useEffect(() => {
    return () => {
      // Stop theme monitoring
      if (themeObserverRef.current) {
        themeObserverRef.current.disconnect()
      }

      // Remove container
      if (containerRef.current?.parentNode) {
        containerRef.current.parentNode.removeChild(containerRef.current)
      }

      // Clean up global callback
      if (window.initReCaptcha) {
        delete window.initReCaptcha
      }

      console.log('[reCAPTCHA] Cleanup complete')
    }
  }, [])

  // The app renders while the configuration loads. Verification already runs
  // behind the rendered app (see the last return), so holding the app back for
  // the configuration protected nothing; it only made every page wait one
  // extra round trip to WordPress before requesting its own content.

  // Handle errors
  if (error) {
    console.error('[reCAPTCHA] Gate error:', error)
    // Allow access if reCAPTCHA fails (graceful degradation)
    return <>{children}</>
  }

  // Handle disabled reCAPTCHA (wpConfig is undefined while it is still loading)
  if (!config.recaptcha.enabled || (wpConfig && !wpConfig.enabled)) {
    console.log('[reCAPTCHA] Service disabled, allowing access')
    return <>{children}</>
  }

  // Block user if score is too low
  if (isBlocked) {
    return <BlockedPage />
  }

  // Allow access if verified or still verifying
  return <>{children}</>
}

export default ReCaptchaGate
