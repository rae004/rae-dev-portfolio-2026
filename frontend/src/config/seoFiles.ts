// The robots.txt and sitemap.xml written into each build (see the plugin in
// vite.config.ts). Kept here, free of browser and Vite imports, so the build
// config and the tests can both use it.

export const SITE_ORIGIN = 'https://rae-dev.com'

// The pages a visitor can reach from the navigation, as paths. Detail pages
// (a resume item, a photo collection) come from WordPress and are found by
// following links from these.
export const SITEMAP_PATHS = [
  '/',
  '/resume',
  '/projects',
  '/media',
  '/photos',
  '/contact',
  '/accessibility',
] as const

/**
 * Only the production site should be indexed. The dev site and local builds
 * tell every crawler to stay out.
 */
export const buildRobotsTxt = (appEnv: string): string =>
  appEnv === 'production'
    ? `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n'

export const buildSitemapXml = (): string =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...SITEMAP_PATHS.map(path => `  <url><loc>${SITE_ORIGIN}${path}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n')
