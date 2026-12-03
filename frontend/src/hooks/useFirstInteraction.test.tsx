import { describe, it, expect } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useFirstInteraction } from './useFirstInteraction'

describe('useFirstInteraction', () => {
  it('is false until the visitor does something', () => {
    const { result } = renderHook(() => useFirstInteraction())
    expect(result.current).toBe(false)
  })

  it.each(['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart'])(
    'turns true on %s',
    eventName => {
      const { result } = renderHook(() => useFirstInteraction())
      act(() => {
        window.dispatchEvent(new Event(eventName))
      })
      expect(result.current).toBe(true)
    }
  )

  it('sees a scroll inside a nested scroll container (scroll does not bubble)', () => {
    const scroller = document.createElement('div')
    document.body.appendChild(scroller)
    const { result } = renderHook(() => useFirstInteraction())
    act(() => {
      scroller.dispatchEvent(new Event('scroll'))
    })
    expect(result.current).toBe(true)
    scroller.remove()
  })

  it('stays true afterwards', () => {
    const { result, rerender } = renderHook(() => useFirstInteraction())
    act(() => {
      window.dispatchEvent(new Event('keydown'))
    })
    rerender()
    expect(result.current).toBe(true)
  })
})
