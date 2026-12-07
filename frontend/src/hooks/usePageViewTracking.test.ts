import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const routerState = vi.hoisted(() => ({
  resolvedLocation: undefined as { pathname: string } | undefined,
}))
vi.mock('@tanstack/react-router', () => ({
  useRouterState: ({ select }: { select: (state: typeof routerState) => unknown }) =>
    select(routerState),
}))

const trackPageView = vi.hoisted(() => vi.fn())
vi.mock('../utils/analytics', () => ({ trackPageView }))

import { usePageViewTracking } from './usePageViewTracking'

describe('usePageViewTracking', () => {
  beforeEach(() => {
    trackPageView.mockClear()
    routerState.resolvedLocation = undefined
  })

  it('sends nothing while the first page is still loading', () => {
    renderHook(() => usePageViewTracking())

    expect(trackPageView).not.toHaveBeenCalled()
  })

  it('sends one page view when the first page has loaded', () => {
    routerState.resolvedLocation = { pathname: '/' }
    const { rerender } = renderHook(() => usePageViewTracking())
    rerender()

    expect(trackPageView).toHaveBeenCalledTimes(1)
    expect(trackPageView).toHaveBeenCalledWith('/')
  })

  it('sends one page view for each change of page', () => {
    routerState.resolvedLocation = { pathname: '/' }
    const { rerender } = renderHook(() => usePageViewTracking())

    routerState.resolvedLocation = { pathname: '/resume' }
    rerender()
    routerState.resolvedLocation = { pathname: '/photos/street' }
    rerender()

    expect(trackPageView.mock.calls).toEqual([['/'], ['/resume'], ['/photos/street']])
  })

  it('does not count a re-render of the same page', () => {
    routerState.resolvedLocation = { pathname: '/resume' }
    const { rerender } = renderHook(() => usePageViewTracking())
    rerender()
    rerender()

    expect(trackPageView).toHaveBeenCalledTimes(1)
  })
})
