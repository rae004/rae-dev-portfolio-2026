import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useDocumentTitle } from './useDocumentTitle'

describe('useDocumentTitle', () => {
  it('appends the site name', () => {
    renderHook(() => useDocumentTitle('Resume'))
    expect(document.title).toBe('Resume | Rae Dev Portfolio')
  })

  it('uses the site name alone without a title', () => {
    renderHook(() => useDocumentTitle(undefined))
    expect(document.title).toBe('Rae Dev Portfolio')
  })

  it('follows a title that arrives later and resets on unmount', () => {
    const { rerender, unmount } = renderHook(({ t }) => useDocumentTitle(t), {
      initialProps: { t: undefined as string | undefined },
    })
    expect(document.title).toBe('Rae Dev Portfolio')
    rerender({ t: 'My Project' })
    expect(document.title).toBe('My Project | Rae Dev Portfolio')
    unmount()
    expect(document.title).toBe('Rae Dev Portfolio')
  })
})
