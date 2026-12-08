import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const measurementId = vi.hoisted(() => ({ value: '' }))
vi.mock('../config/environment', () => ({
  getAnalyticsMeasurementId: () => measurementId.value,
}))

import { isAnalyticsEnabled, resetAnalyticsForTests, trackPageView } from './analytics'

const gtagScripts = () =>
  Array.from(document.head.querySelectorAll<HTMLScriptElement>('script[src*="googletagmanager"]'))

// Each dataLayer entry is an `arguments` object; turn them into arrays.
const sent = () => (window.dataLayer ?? []).map(entry => Array.from(entry as ArrayLike<unknown>))
const pageViews = () =>
  sent().filter(([command, name]) => command === 'event' && name === 'page_view')

describe('analytics', () => {
  beforeEach(() => {
    resetAnalyticsForTests()
    delete window.dataLayer
    delete window.gtag
    gtagScripts().forEach(script => script.remove())
    document.title = 'Resume | Rae Dev Portfolio'
  })

  afterEach(() => {
    measurementId.value = ''
  })

  describe('with no measurement ID (local and dev)', () => {
    it('loads no Google script and sends nothing', () => {
      trackPageView('/resume')

      expect(isAnalyticsEnabled()).toBe(false)
      expect(gtagScripts()).toHaveLength(0)
      expect(window.dataLayer).toBeUndefined()
      expect(window.gtag).toBeUndefined()
    })
  })

  describe('with a measurement ID (prod)', () => {
    beforeEach(() => {
      measurementId.value = 'G-TEST123'
    })

    it('loads gtag.js once, for that ID, without blocking the page', () => {
      trackPageView('/')
      trackPageView('/resume')

      expect(isAnalyticsEnabled()).toBe(true)
      const scripts = gtagScripts()
      expect(scripts).toHaveLength(1)
      expect(scripts[0].src).toBe('https://www.googletagmanager.com/gtag/js?id=G-TEST123')
      expect(scripts[0].async).toBe(true)
    })

    it("turns off Google's automatic page view", () => {
      trackPageView('/')

      expect(sent()).toContainEqual(['config', 'G-TEST123', { send_page_view: false }])
    })

    it('pushes `arguments` objects, which is the only form gtag.js reads', () => {
      trackPageView('/')

      expect(window.dataLayer!.every(entry => !Array.isArray(entry))).toBe(true)
    })

    it('sends a page view with the current address and title', () => {
      trackPageView('/resume')

      expect(pageViews()).toEqual([
        [
          'event',
          'page_view',
          { page_location: window.location.href, page_title: 'Resume | Rae Dev Portfolio' },
        ],
      ])
    })

    it('counts the first page once when it is reported twice', () => {
      trackPageView('/')
      trackPageView('/')

      expect(pageViews()).toHaveLength(1)
    })

    it('sends one page view per page visited, a return visit included', () => {
      trackPageView('/')
      trackPageView('/resume')
      trackPageView('/')

      expect(pageViews()).toHaveLength(3)
    })
  })
})
