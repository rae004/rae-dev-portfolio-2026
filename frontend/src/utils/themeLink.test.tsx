import { describe, expect, it, beforeEach, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import ThemeSwitcher from '../components/ThemeSwitcher'
import { getLinkedTheme, validateThemeSearch } from './themeLink'
import { themeSearchMiddlewares } from './themeLinkMiddleware'
import indexHtml from '../../index.html?raw'
import switcherSource from '../components/ThemeSwitcher.tsx?raw'

// jsdom has no matchMedia; the switcher asks it for the system colour scheme.
function mockMatchMedia() {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  })
}

const THEMES = ['acid', 'black', 'forest']

describe('validateThemeSearch', () => {
  it('keeps a text theme and nothing else', () => {
    expect(validateThemeSearch({ theme: 'acid', q: 'x' })).toEqual({ theme: 'acid' })
  })

  it('drops a theme that is not text', () => {
    expect(validateThemeSearch({ theme: 2009 })).toEqual({})
    expect(validateThemeSearch({ theme: '' })).toEqual({})
    expect(validateThemeSearch({})).toEqual({})
  })
})

describe('getLinkedTheme', () => {
  it('returns a theme from the list', () => {
    expect(getLinkedTheme('acid', THEMES)).toBe('acid')
  })

  it('returns nothing for an unknown name or a non-text value', () => {
    expect(getLinkedTheme('nope', THEMES)).toBeUndefined()
    expect(getLinkedTheme(undefined, THEMES)).toBeUndefined()
    expect(getLinkedTheme(['acid'], THEMES)).toBeUndefined()
  })
})

// The real router with the root route's search settings: the parameter must
// follow the visitor from page to page and go when they pick a theme.
function renderSite(initialUrl: string) {
  const rootRoute = createRootRoute({
    validateSearch: validateThemeSearch,
    search: { middlewares: themeSearchMiddlewares },
    component: () => (
      <>
        <ThemeSwitcher />
        <Link to='/contact'>Other page</Link>
        <Outlet />
      </>
    ),
  })
  const home = createRoute({ getParentRoute: () => rootRoute, path: '/', component: () => null })
  const other = createRoute({
    getParentRoute: () => rootRoute,
    path: '/contact',
    component: () => <p>other page body</p>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([home, other]),
    history: createMemoryHistory({ initialEntries: [initialUrl] }),
  })
  render(<RouterProvider router={router} />)
  return router
}

describe('?theme= with the router', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
    mockMatchMedia()
  })

  it('carries the linked theme to the next page and saves nothing', async () => {
    const router = renderSite('/?theme=acid')
    await act(() => router.load())
    expect(document.documentElement.getAttribute('data-theme')).toBe('acid')

    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: 'Other page' }))
    })
    expect(await screen.findByText('other page body')).toBeInTheDocument()

    expect(router.state.location.pathname).toBe('/contact')
    expect(router.state.location.search).toEqual({ theme: 'acid' })
    expect(document.documentElement.getAttribute('data-theme')).toBe('acid')
    expect(localStorage.getItem('theme')).toBeNull()
  })

  it('removes the parameter and saves the choice when a theme is picked', async () => {
    const router = renderSite('/contact?theme=acid')
    await act(() => router.load())

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Switch to Forest theme' }))
    })
    await act(() => router.latestLoadPromise ?? Promise.resolve())

    expect(router.state.location.pathname).toBe('/contact')
    expect(router.state.location.search).toEqual({})
    expect(router.state.location.href).toBe('/contact')
    expect(document.documentElement.getAttribute('data-theme')).toBe('forest')
    expect(localStorage.getItem('theme')).toBe('forest')
  })

  it('adds no parameter to links when none was given', async () => {
    const router = renderSite('/')
    await act(() => router.load())
    expect(screen.getByRole('link', { name: 'Other page' })).toHaveAttribute('href', '/contact')
  })
})

describe('index.html pre-paint script', () => {
  // The script cannot import the theme list, so it carries a copy.
  const themeScript = indexHtml.slice(
    indexHtml.indexOf('const validThemes'),
    indexHtml.indexOf("setAttribute('data-theme'")
  )

  it('reads the theme parameter before the saved theme', () => {
    expect(themeScript).toContain(".get('theme')")
    expect(themeScript.indexOf('linked &&')).toBeLessThan(themeScript.indexOf('saved &&'))
    // Only localStorage.getItem: the linked theme is never saved.
    expect(themeScript).not.toContain('setItem')
  })

  it('accepts the same themes as the switcher', () => {
    const inScript = [...themeScript.matchAll(/'([a-z]+)',/g)].map(match => match[1])
    const groups = switcherSource.slice(
      switcherSource.indexOf('themeGroups'),
      switcherSource.indexOf('allThemeIds')
    )
    const inSwitcher = [...groups.matchAll(/\bid:\s*'([a-z-]+)'/g)].map(match => match[1])
    expect(inSwitcher.length).toBeGreaterThan(0)
    expect([...inScript].sort()).toEqual([...inSwitcher].sort())
  })
})
