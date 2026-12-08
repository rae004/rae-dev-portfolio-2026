import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createMemoryHistory, createRouter } from '@tanstack/react-router'

// Mutable so each test can switch the feature on or off.
const features = vi.hoisted(() => ({ blog: false, photos: false }))
vi.mock('../config/features', () => ({ FEATURES: features }))

import { routeTree } from '../routeTree.gen'

// Resolve a URL through the real route tree, redirects included, without
// rendering anything.
const visit = async (path: string) => {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  await router.load()
  return {
    pathname: router.state.location.pathname,
    matchedRouteIds: router.state.matches.map(match => match.routeId),
  }
}

describe('/photos routes', () => {
  beforeEach(() => {
    features.photos = false
  })

  describe('while the photos feature is off', () => {
    it('sends /photos home', async () => {
      expect((await visit('/photos')).pathname).toBe('/')
    })

    it('sends a theme page home too', async () => {
      const result = await visit('/photos/travel')

      expect(result.pathname).toBe('/')
      expect(result.matchedRouteIds).not.toContain('/photos/$collectionSlug')
    })
  })

  describe('once the photos feature is on', () => {
    beforeEach(() => {
      features.photos = true
    })

    it('serves the landing page at /photos', async () => {
      const result = await visit('/photos')

      expect(result.pathname).toBe('/photos')
      expect(result.matchedRouteIds).toContain('/photos')
      expect(result.matchedRouteIds).not.toContain('/photos/$collectionSlug')
    })

    it('serves a theme page at /photos/<slug> with the slug as a param', async () => {
      const router = createRouter({
        routeTree,
        history: createMemoryHistory({ initialEntries: ['/photos/family-trips'] }),
      })
      await router.load()

      const match = router.state.matches.find(m => m.routeId === '/photos/$collectionSlug')
      expect(router.state.location.pathname).toBe('/photos/family-trips')
      expect(match?.params).toEqual({ collectionSlug: 'family-trips' })
    })
  })

  it('leaves the other sections alone', async () => {
    expect((await visit('/media')).pathname).toBe('/media')
    expect((await visit('/resume')).pathname).toBe('/resume')
  })
})
