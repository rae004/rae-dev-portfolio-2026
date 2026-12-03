import { afterEach, describe, expect, it } from 'vitest'
import {
  buildRoutePreloadScriptBody,
  buildRoutePreloadScriptTag,
  findSplitPageFiles,
} from './routePreload'

const files = { '/': '/assets/HomePage-abc.js', '/contact': '/assets/ContactPage-def.js' }

const runScriptAt = (path: string) => {
  window.history.pushState({}, '', path)
  new Function(buildRoutePreloadScriptBody(files))()
}
const preload = () => document.head.querySelector('link[rel="modulepreload"]')

afterEach(() => {
  document.head.querySelectorAll('link').forEach(link => link.remove())
  window.history.pushState({}, '', '/')
})

describe('findSplitPageFiles', () => {
  it('maps each split page to its built file', () => {
    const bundle = {
      a: { type: 'chunk', fileName: 'assets/index-1.js', facadeModuleId: '/app/index.html' },
      b: {
        type: 'chunk',
        fileName: 'assets/HomePage-abc.js',
        facadeModuleId: '/app/frontend/src/pages/HomePage.tsx',
      },
      c: {
        type: 'chunk',
        fileName: 'assets/ContactPage-def.js',
        facadeModuleId: 'C:\\app\\frontend\\src\\pages\\ContactPage.tsx',
      },
      d: { type: 'asset', fileName: 'assets/index-1.css' },
      e: { type: 'chunk', fileName: 'assets/shared-2.js', facadeModuleId: null },
    }

    expect(findSplitPageFiles(bundle)).toEqual(files)
  })

  it('finds nothing without a bundle (the dev server)', () => {
    expect(findSplitPageFiles(undefined)).toEqual({})
  })
})

describe('the inline route preload script', () => {
  it.each([
    ['/', '/assets/HomePage-abc.js'],
    ['/contact', '/assets/ContactPage-def.js'],
    ['/contact/', '/assets/ContactPage-def.js'],
  ])('preloads the page file on %s', (path, file) => {
    runScriptAt(path)

    expect(preload()).toHaveAttribute('href', file)
  })

  it.each(['/photos', '/resume', '/contact/extra'])('preloads nothing on %s', path => {
    runScriptAt(path)

    expect(preload()).toBeNull()
  })
})

describe('buildRoutePreloadScriptTag', () => {
  it('wraps the script for index.html', () => {
    const tag = buildRoutePreloadScriptTag(files)

    expect(tag.startsWith('<script>')).toBe(true)
    expect(tag.endsWith('</script>')).toBe(true)
  })

  it('adds nothing when no page was split out', () => {
    expect(buildRoutePreloadScriptTag({})).toBe('')
  })
})
