import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useNoIndex } from './useNoIndex'

const robots = () => document.head.querySelectorAll('meta[name="robots"]')

describe('useNoIndex', () => {
  afterEach(() => {
    robots().forEach(m => m.remove())
  })

  it('adds a noindex tag while mounted and removes it on unmount', () => {
    const { unmount } = renderHook(() => useNoIndex())
    expect(robots()).toHaveLength(1)
    expect(robots()[0]).toHaveAttribute('content', 'noindex')
    unmount()
    expect(robots()).toHaveLength(0)
  })

  it('follows the active flag', () => {
    const { rerender } = renderHook(({ on }) => useNoIndex(on), { initialProps: { on: false } })
    expect(robots()).toHaveLength(0)
    rerender({ on: true })
    expect(robots()).toHaveLength(1)
    rerender({ on: false })
    expect(robots()).toHaveLength(0)
  })

  it('does not duplicate or remove a tag it did not add', () => {
    const own = document.createElement('meta')
    own.name = 'robots'
    own.content = 'index'
    document.head.appendChild(own)
    const { unmount } = renderHook(() => useNoIndex())
    expect(robots()).toHaveLength(1)
    unmount()
    expect(robots()).toHaveLength(1)
    expect(robots()[0]).toBe(own)
  })
})
