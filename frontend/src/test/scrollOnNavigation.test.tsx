import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

// The gate needs Google's script; the router wiring is what is under test.
vi.mock('../components/ReCaptchaGate', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

import App from '../App'

describe('scroll position on navigation', () => {
  it('starts a newly opened page at the top', async () => {
    // jsdom has no matchMedia, which the theme switcher reads.
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    window.history.pushState({}, '', '/nope')
    render(<App />)
    await screen.findByRole('heading', { name: 'Page not found' })
    scrollTo.mockClear()

    fireEvent.click(screen.getAllByRole('link', { name: /back to home/i })[0])

    await waitFor(() => expect(window.location.pathname).toBe('/'))
    await waitFor(() =>
      expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0, left: 0 }))
    )
  })
})
