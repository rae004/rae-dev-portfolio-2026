/**
 * Environment Configuration
 *
 * Provides robust, type-safe environment detection and configuration
 * for three environments: local, development, and production.
 */

import { WP_API_BASES } from './apiOrigins'

export type Environment = 'local' | 'development' | 'production'

export interface EnvironmentConfig {
  name: Environment
  wpApiBase: string
  // Contact form API Gateway endpoint. Filled in per env after CDK deploy
  // outputs the URL. Empty string disables form submission with a clear UI
  // message (useful when running local without a deployed Lambda).
  contactApiUrl: string
  isDevelopment: boolean
  isProduction: boolean
  isLocal: boolean
  recaptcha: {
    enabled: boolean
    siteKeyV3?: string
    siteKeyV2?: string
    threshold: number
    badgePosition: 'bottomright' | 'bottomleft' | 'inline'
  }
  analytics: {
    // Google Analytics 4 measurement ID (public value). An empty string
    // turns analytics off: no Google script is loaded and nothing is sent.
    measurementId: string
  }
}

/**
 * Environment-specific configurations
 */
const ENVIRONMENT_CONFIGS: Record<
  Environment,
  Omit<EnvironmentConfig, 'isDevelopment' | 'isProduction' | 'isLocal'>
> = {
  // NOTE on `contactApiUrl`: this is the API Gateway HTTP API URL output
  // by the `RaePortfolioDev` CDK stack (`ContactApiUrl` output). The URL
  // is stable as long as the `ContactHttpApi` construct is not recreated
  // (rename, destroy+redeploy, or other CFN replacement). After every
  // `cdk deploy`, verify it still matches with:
  //   aws cloudformation describe-stacks --stack-name RaePortfolioDev \
  //     --query "Stacks[0].Outputs[?OutputKey=='ContactApiUrl'].OutputValue" \
  //     --output text
  // If it changed, update BOTH `local` and `development` entries and ship a
  // frontend rebuild. See documentation/AWS_DEPLOYMENT_GUIDE.md -> "Contact form API URL".

  local: {
    name: 'local',
    wpApiBase: WP_API_BASES.local,
    // Local dev points at the deployed dev Lambda (CORS allows
    // localhost:5173/5174).
    contactApiUrl: 'https://hk9hc83vc3.execute-api.us-east-1.amazonaws.com/contact',
    recaptcha: {
      enabled: true, // Enabled for local testing
      threshold: 0.1,
      badgePosition: 'bottomright',
    },
    analytics: { measurementId: '' }, // Off: only real visitors are counted.
  },
  development: {
    name: 'development',
    wpApiBase: WP_API_BASES.development,
    contactApiUrl: 'https://hk9hc83vc3.execute-api.us-east-1.amazonaws.com/contact',
    recaptcha: {
      enabled: true, // Will be dynamically loaded from WordPress
      threshold: 0.1, // Default, will be overridden by WordPress settings
      badgePosition: 'bottomright',
    },
    analytics: { measurementId: '' }, // Off: only real visitors are counted.
  },
  production: {
    name: 'production',
    wpApiBase: WP_API_BASES.production,
    // `ContactApiUrl` output of the RaePortfolioProd stack (deployed 2026-09-27).
    contactApiUrl: 'https://9h15swpj41.execute-api.us-east-1.amazonaws.com/contact',
    recaptcha: {
      enabled: true, // Will be dynamically loaded from WordPress
      threshold: 0.1, // Default, will be overridden by WordPress settings
      badgePosition: 'bottomright',
    },
    // GA4 web data stream for https://rae-dev.com. In that stream's Enhanced
    // measurement settings, "Page changes based on browser history events" is
    // off: the app sends each page view itself (src/utils/analytics.ts).
    analytics: { measurementId: 'G-LY8DLY31Y5' },
  },
}

/**
 * Detect current environment from build-time constants
 */
function detectEnvironment(): Environment {
  // Check for compile-time environment variable (set by Vite define)
  if (typeof __APP_ENV__ !== 'undefined') {
    const env = __APP_ENV__ as string
    if (env === 'local' || env === 'development' || env === 'production') {
      return env
    }
  }

  // Fallback to runtime detection for development
  if (import.meta.env.DEV) {
    return 'local'
  }

  // Default to production for builds
  return 'production'
}

/**
 * Create complete environment configuration
 */
function createEnvironmentConfig(): EnvironmentConfig {
  const env = detectEnvironment()
  const baseConfig = ENVIRONMENT_CONFIGS[env]

  return {
    ...baseConfig,
    isDevelopment: env === 'development',
    isProduction: env === 'production',
    isLocal: env === 'local',
  }
}

// Export singleton configuration
export const config = createEnvironmentConfig()

/**
 * Utility functions for environment checking
 */
export const isLocal = () => config.isLocal
export const isDevelopment = () => config.isDevelopment
export const isProduction = () => config.isProduction

/**
 * Get WordPress API base URL for current environment
 */
export const getWordPressApiBase = () => config.wpApiBase

/**
 * Development logging utility
 */
export const devLog = (...args: unknown[]) => {
  if (config.isLocal || config.isDevelopment) {
    console.log(`[${config.name.toUpperCase()}]`, ...args)
  }
}

/**
 * Get reCAPTCHA configuration for current environment
 */
export const getReCaptchaConfig = () => config.recaptcha

/**
 * Check if reCAPTCHA is enabled in current environment
 */
export const isReCaptchaEnabled = () => config.recaptcha.enabled

/**
 * Google Analytics 4 measurement ID for current environment ('' when off)
 */
export const getAnalyticsMeasurementId = () => config.analytics.measurementId

/**
 * Get reCAPTCHA badge position for current environment
 */
export const getReCaptchaBadgePosition = () => config.recaptcha.badgePosition

/**
 * Validate environment configuration at startup
 */
export const validateEnvironment = () => {
  const { name, wpApiBase, recaptcha } = config

  devLog('Environment detected:', name)
  devLog('WordPress API Base:', wpApiBase)
  devLog('reCAPTCHA enabled:', recaptcha.enabled)

  // Validate API URL format
  try {
    new URL(wpApiBase)
  } catch (error) {
    console.error('Invalid WordPress API base URL:', wpApiBase, error)
    throw new Error(`Invalid WordPress API configuration for environment: ${name}`)
  }

  // Warn about localhost in non-local environments
  if (!config.isLocal && wpApiBase.includes('localhost')) {
    console.warn('⚠️  Using localhost API URL in non-local environment!')
  }

  // reCAPTCHA configuration validation
  if (recaptcha.enabled && !config.isLocal) {
    devLog('reCAPTCHA configuration will be loaded from WordPress API')
  }

  return config
}
