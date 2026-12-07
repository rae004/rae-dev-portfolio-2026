/**
 * Google Analytics 4.
 *
 * Off unless the environment has a measurement ID (production only, see
 * config/environment.ts). When off, no Google script is requested and nothing
 * is sent.
 *
 * The app is a single-page app, so Google's automatic page view would only
 * count the landing page. It is switched off (`send_page_view: false`) and
 * each page view is sent from here, once per route, by usePageViewTracking.
 */
import { getAnalyticsMeasurementId } from '../config/environment'

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
  }
}

const GTAG_SRC = 'https://www.googletagmanager.com/gtag/js'

let started = false
let lastPath: string | null = null

export const isAnalyticsEnabled = (): boolean => getAnalyticsMeasurementId() !== ''

/**
 * Loads gtag.js and configures the property. Safe to call more than once.
 */
function startAnalytics(measurementId: string): void {
  if (started) return
  started = true

  window.dataLayer = window.dataLayer ?? []
  window.gtag = function gtag() {
    // gtag.js only reads entries that are `arguments` objects; an array
    // (rest parameters) is ignored.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments)
  }
  window.gtag('js', new Date())
  window.gtag('config', measurementId, { send_page_view: false })

  const script = document.createElement('script')
  script.async = true
  script.src = `${GTAG_SRC}?id=${encodeURIComponent(measurementId)}`
  document.head.appendChild(script)
}

/**
 * Sends one page view for `path`. A repeat of the path just sent is ignored,
 * so a re-render (or React StrictMode running an effect twice) cannot count a
 * page twice.
 */
export function trackPageView(path: string): void {
  const measurementId = getAnalyticsMeasurementId()
  if (measurementId === '') return
  if (path === lastPath) return
  lastPath = path

  startAnalytics(measurementId)
  window.gtag?.('event', 'page_view', {
    page_location: window.location.href,
    page_title: document.title,
  })
}

/** Test helper: forget what has been loaded and sent. */
export function resetAnalyticsForTests(): void {
  started = false
  lastPath = null
}
