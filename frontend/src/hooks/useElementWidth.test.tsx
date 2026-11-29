import { describe, it, expect, afterEach, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { useElementWidth } from './useElementWidth'

const Probe = () => {
  const [ref, width] = useElementWidth<HTMLDivElement>()
  return (
    <div ref={ref} data-testid='probe'>
      {width}
    </div>
  )
}

// jsdom does no layout, so clientWidth is always 0. Pretend the element is
// as wide as `value.current`.
const stubClientWidth = (value: { current: number }) =>
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => value.current)

describe('useElementWidth', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('reports the element width on first render', () => {
    stubClientWidth({ current: 640 })

    render(<Probe />)

    expect(screen.getByTestId('probe')).toHaveTextContent('640')
  })

  it('follows the element as a ResizeObserver reports changes', () => {
    const width = { current: 640 }
    stubClientWidth(width)
    let notify: () => void = () => {}
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          notify = callback
        }
        observe() {}
        disconnect = disconnect
      }
    )
    const { unmount } = render(<Probe />)

    width.current = 320
    act(() => notify())

    expect(screen.getByTestId('probe')).toHaveTextContent('320')

    unmount()
    expect(disconnect).toHaveBeenCalled()
  })

  it('falls back to window resize where ResizeObserver does not exist', () => {
    const width = { current: 640 }
    stubClientWidth(width)
    vi.stubGlobal('ResizeObserver', undefined)
    const remove = vi.spyOn(window, 'removeEventListener')
    const { unmount } = render(<Probe />)

    width.current = 900
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })

    expect(screen.getByTestId('probe')).toHaveTextContent('900')

    unmount()
    expect(remove).toHaveBeenCalledWith('resize', expect.any(Function))
  })
})
