import { describe, it, expect } from 'vitest'
import { buildRobotsTxt, buildSitemapXml, SITEMAP_PATHS, SITE_ORIGIN } from './seoFiles'

describe('buildRobotsTxt', () => {
  it('lets crawlers in on production and points them at the sitemap', () => {
    const robots = buildRobotsTxt('production')

    expect(robots).toContain('User-agent: *\nAllow: /\n')
    expect(robots).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`)
    expect(robots).not.toContain('Disallow')
  })

  it.each(['development', 'local', 'staging'])('keeps crawlers out of %s', appEnv => {
    expect(buildRobotsTxt(appEnv)).toBe('User-agent: *\nDisallow: /\n')
  })
})

describe('buildSitemapXml', () => {
  it('lists every page once, as an absolute production URL', () => {
    const locs = [...buildSitemapXml().matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1])

    expect(locs).toEqual(SITEMAP_PATHS.map(path => `${SITE_ORIGIN}${path}`))
    expect(new Set(locs).size).toBe(locs.length)
  })

  it('is a sitemap document', () => {
    const xml = buildSitemapXml()

    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')
    expect(xml.trimEnd().endsWith('</urlset>')).toBe(true)
  })

  it('only lists pages that have a route file', () => {
    const routeFiles = Object.keys(import.meta.glob('../routes/**/*.tsx'))

    // A page is either routes/<name>.tsx or, where it has pages under it,
    // routes/<name>/index.tsx.
    for (const path of SITEMAP_PATHS) {
      const name = path === '/' ? 'index' : path.slice(1)
      const candidates = [`../routes/${name}.tsx`, `../routes/${name}/index.tsx`]
      expect(
        candidates.some(file => routeFiles.includes(file)),
        path
      ).toBe(true)
    }
  })
})
