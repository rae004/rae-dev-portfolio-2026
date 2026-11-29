import { describe, it, expect, afterEach, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import Reveal from './Reveal'
import { installIntersectionObserverMock } from '../../test/intersectionObserverMock'

describe('Reveal', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const wrapper = () => screen.getByText('content').parentElement as HTMLElement

  it('renders its children in the page from the start', () => {
    installIntersectionObserverMock()

    render(
      <Reveal>
        <span>content</span>
      </Reveal>
    )

    // Hidden only by opacity, never removed: still there for assistive tech
    // and for search engines.
    expect(screen.getByText('content')).toBeInTheDocument()
  })

  it('starts in its hidden state and reveals when scrolled into view', () => {
    const io = installIntersectionObserverMock()
    render(
      <Reveal>
        <span>content</span>
      </Reveal>
    )
    expect(wrapper()).toHaveAttribute('data-revealed', 'false')
    expect(wrapper().className).toContain('motion-safe:opacity-0')

    act(() => io.intersect(wrapper()))

    expect(wrapper()).toHaveAttribute('data-revealed', 'true')
    expect(wrapper().className).not.toContain('motion-safe:opacity-0')
  })

  it('never hides content from visitors who prefer reduced motion', () => {
    installIntersectionObserverMock()
    render(
      <Reveal>
        <span>content</span>
      </Reveal>
    )

    // Every class that hides or moves the content is behind motion-safe:,
    // which does not apply under prefers-reduced-motion.
    const hiding = wrapper()
      .className.split(/\s+/)
      .filter(name => /opacity-0|translate|transition|duration|ease/.test(name))
    expect(hiding.length).toBeGreaterThan(0)
    hiding.forEach(name => expect(name.startsWith('motion-safe:')).toBe(true))
  })

  it('does not replay: once revealed it stays revealed and stops watching', () => {
    const io = installIntersectionObserverMock()
    render(
      <Reveal>
        <span>content</span>
      </Reveal>
    )
    act(() => io.intersect(wrapper()))

    expect(io.observed).not.toContain(wrapper())
    expect(wrapper()).toHaveAttribute('data-revealed', 'true')
  })

  it('shows content immediately where IntersectionObserver does not exist', () => {
    vi.stubGlobal('IntersectionObserver', undefined)

    render(
      <Reveal>
        <span>content</span>
      </Reveal>
    )

    expect(wrapper()).toHaveAttribute('data-revealed', 'true')
  })

  it('keeps the className it is given', () => {
    installIntersectionObserverMock()

    render(
      <Reveal className='flex gap-2'>
        <span>content</span>
      </Reveal>
    )

    expect(wrapper()).toHaveClass('flex', 'gap-2')
  })
})
