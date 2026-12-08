import { afterEach, describe, expect, it } from 'vitest'
import {
  buildRoutePreloadScriptBody,
  buildRoutePreloadScriptTag,
  findSplitPageFiles,
  SPLIT_PAGES,
  type PagePreload,
} from './routePreload'

// Every route file, read at test time, so a new route cannot be added
// without a preload entry.
const routeFiles = import.meta.glob('../routes/**/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const pages: PagePreload[] = [
  ['^/$', ['/assets/HomePage-a.js']],
  ['^/resume$', ['/assets/ResumePage-b.js', '/assets/SkillPill-s.js']],
  ['^/resume/[^/]+$', ['/assets/ResumeDetailPage-c.js', '/assets/SkillPill-s.js']],
  ['^/photos/[^/]+$', ['/assets/PhotoCollectionPage-d.js']],
]

const runScriptAt = (path: string) => {
  window.history.pushState({}, '', path)
  new Function(buildRoutePreloadScriptBody(pages))()
}
const preloaded = () =>
  [...document.head.querySelectorAll('link[rel="modulepreload"]')].map(link =>
    link.getAttribute('href')
  )

afterEach(() => {
  document.head.querySelectorAll('link').forEach(link => link.remove())
  window.history.pushState({}, '', '/')
})

describe('SPLIT_PAGES', () => {
  it('has an entry for every page a route loads on demand', () => {
    const lazyPages = Object.values(routeFiles)
      .flatMap(source => [...source.matchAll(/import\('(?:\.\.\/)+pages\/(\w+)'\)/g)])
      .map(match => match[1])
      // Not linked or indexed: switched off, or only reached by typing the address.
      .filter(page => !['BlogPage', 'BlockedPage'].includes(page))
      .sort()

    expect(lazyPages.length).toBeGreaterThan(5)
    expect(
      SPLIT_PAGES.map(page => page.source.replace(/^src\/pages\/|\.tsx$/g, '')).sort()
    ).toEqual(lazyPages)
  })

  it('loads no page with the main script', () => {
    const staticPageImports = Object.entries(routeFiles).filter(([, source]) =>
      /from '(?:\.\.\/)+pages\//.test(source)
    )

    expect(staticPageImports.map(([file]) => file)).toEqual([])
  })

  it.each([
    ['/', 'HomePage'],
    ['/resume', 'ResumePage'],
    ['/resume/124', 'ResumeDetailPage'],
    ['/projects', 'ProjectsPage'],
    ['/projects/134', 'SoftwareProjectDetailPage'],
    ['/media', 'EnhancedMediaPage'],
    ['/media/169', 'MediaDetailPage'],
    ['/photos', 'PhotosPage'],
    ['/photos/studio-years', 'PhotoCollectionPage'],
    ['/contact', 'ContactPage'],
    ['/accessibility', 'AccessibilityPage'],
  ])('matches %s to %s only', (path, page) => {
    const matches = SPLIT_PAGES.filter(entry => new RegExp(entry.pattern).test(path))

    expect(matches.map(entry => entry.source)).toEqual([`src/pages/${page}.tsx`])
  })

  it.each(['/nope', '/resume/124/extra', '/photos/a/b'])('matches nothing for %s', path => {
    expect(SPLIT_PAGES.some(entry => new RegExp(entry.pattern).test(path))).toBe(false)
  })
})

describe('findSplitPageFiles', () => {
  const bundle = {
    main: {
      type: 'chunk',
      fileName: 'assets/index-1.js',
      facadeModuleId: '/app/index.html',
      isEntry: true,
      imports: [],
    },
    resume: {
      type: 'chunk',
      fileName: 'assets/ResumePage-b.js',
      facadeModuleId: '/app/frontend/src/pages/ResumePage.tsx',
      imports: ['assets/index-1.js', 'assets/SkillPill-s.js'],
    },
    detail: {
      type: 'chunk',
      fileName: 'assets/ResumeDetailPage-c.js',
      facadeModuleId: 'C:\\app\\frontend\\src\\pages\\ResumeDetailPage.tsx',
      imports: ['assets/SkillPill-s.js'],
    },
    shared: {
      type: 'chunk',
      fileName: 'assets/SkillPill-s.js',
      facadeModuleId: null,
      imports: ['assets/index-1.js', 'assets/colors-t.js'],
    },
    deeper: { type: 'chunk', fileName: 'assets/colors-t.js', imports: ['assets/SkillPill-s.js'] },
    css: { type: 'asset', fileName: 'assets/index-1.css' },
  }

  it('lists each page’s own file, then the shared files it imports, at any depth', () => {
    expect(findSplitPageFiles(bundle)).toEqual([
      ['^/resume$', ['/assets/ResumePage-b.js', '/assets/SkillPill-s.js', '/assets/colors-t.js']],
      [
        '^/resume/[^/]+$',
        ['/assets/ResumeDetailPage-c.js', '/assets/SkillPill-s.js', '/assets/colors-t.js'],
      ],
    ])
  })

  it('never lists the main script, which index.html already loads', () => {
    const files = findSplitPageFiles(bundle).flatMap(([, list]) => list)

    expect(files).not.toContain('/assets/index-1.js')
  })

  it('finds nothing without a bundle (the dev server)', () => {
    expect(findSplitPageFiles(undefined)).toEqual([])
  })
})

describe('the inline route preload script', () => {
  it.each([
    ['/', ['/assets/HomePage-a.js']],
    ['/resume', ['/assets/ResumePage-b.js', '/assets/SkillPill-s.js']],
    ['/resume/', ['/assets/ResumePage-b.js', '/assets/SkillPill-s.js']],
    ['/resume/124', ['/assets/ResumeDetailPage-c.js', '/assets/SkillPill-s.js']],
    ['/photos/studio-years', ['/assets/PhotoCollectionPage-d.js']],
  ])('preloads the files for %s', (path, files) => {
    runScriptAt(path)

    expect(preloaded()).toEqual(files)
  })

  it.each(['/nope', '/resume/124/extra'])('preloads nothing on %s', path => {
    runScriptAt(path)

    expect(preloaded()).toEqual([])
  })
})

describe('buildRoutePreloadScriptTag', () => {
  it('wraps the script for index.html', () => {
    const tag = buildRoutePreloadScriptTag(pages)

    expect(tag.startsWith('<script>')).toBe(true)
    expect(tag.endsWith('</script>')).toBe(true)
  })

  it('adds nothing when no page was split out', () => {
    expect(buildRoutePreloadScriptTag([])).toBe('')
  })
})
