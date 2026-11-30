import { describe, it, expect, afterEach, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { useInView } from './useInView'
import { installIntersectionObserverMock } from '../test/intersectionObserverMock'

const Probe = ({ rootMargin }: { rootMargin?: string }) => {
  const [ref, seen] = useInView<HTMLDivElement>({ rootMargin })
  return (
    <div ref={ref} data-testid='probe'>
      {seen ? 'seen' : 'waiting'}
    </div>
  )
}

describe('useInView', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is not seen until the element scrolls into view', () => {
    const io = installIntersectionObserverMock()
    render(<Probe />)
    expect(screen.getByTestId('probe')).toHaveTextContent('waiting')

    act(() => io.intersect(screen.getByTestId('probe')))

    expect(screen.getByTestId('probe')).toHaveTextContent('seen')
  })

  it('ignores a report that the element is still out of view', () => {
    const io = installIntersectionObserverMock()
    render(<Probe />)

    act(() => io.intersect(screen.getByTestId('probe'), false))

    expect(screen.getByTestId('probe')).toHaveTextContent('waiting')
  })

  it('stays seen and stops observing once it has been seen', () => {
    const io = installIntersectionObserverMock()
    render(<Probe />)
    const probe = screen.getByTestId('probe')

    act(() => io.intersect(probe))

    expect(io.observed).not.toContain(probe)
    expect(probe).toHaveTextContent('seen')
  })

  it('passes the root margin to the observer', () => {
    const io = installIntersectionObserverMock()

    render(<Probe rootMargin='0px 0px 80px 0px' />)

    expect(io.options).toContainEqual({ rootMargin: '0px 0px 80px 0px' })
  })

  it('stops observing when the element goes away', () => {
    const io = installIntersectionObserverMock()
    const { unmount } = render(<Probe />)
    expect(io.observed).toHaveLength(1)

    unmount()

    expect(io.observed).toHaveLength(0)
  })

  it('counts as seen straight away where IntersectionObserver does not exist', () => {
    vi.stubGlobal('IntersectionObserver', undefined)

    render(<Probe />)

    expect(screen.getByTestId('probe')).toHaveTextContent('seen')
  })
})
