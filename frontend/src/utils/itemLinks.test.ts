import { describe, it, expect } from 'vitest'
import { mediaLink, needsSlugRedirect, resumeLink, softwareLink } from './itemLinks'

describe('itemLinks', () => {
  it('builds each detail link from the slug', () => {
    expect(mediaLink({ slug: 'bummer-summer-flashlights' })).toEqual({
      to: '/media/$slug',
      params: { slug: 'bummer-summer-flashlights' },
    })
    expect(softwareLink({ slug: 'globe-ui' })).toEqual({
      to: '/projects/$slug',
      params: { slug: 'globe-ui' },
    })
    expect(resumeLink({ slug: 'mutual-of-omaha-engineer-iii' })).toEqual({
      to: '/resume/$slug',
      params: { slug: 'mutual-of-omaha-engineer-iii' },
    })
  })

  it('redirects any URL that is not the current slug, once the item is loaded', () => {
    expect(needsSlugRedirect('169', { slug: 'bummer-summer-flashlights' })).toBe(true)
    expect(needsSlugRedirect('old-name', { slug: 'bummer-summer-flashlights' })).toBe(true)
    expect(needsSlugRedirect('169', undefined)).toBe(false)
    expect(needsSlugRedirect('169', { slug: '' })).toBe(false)
    expect(
      needsSlugRedirect('bummer-summer-flashlights', { slug: 'bummer-summer-flashlights' })
    ).toBe(false)
  })
})
