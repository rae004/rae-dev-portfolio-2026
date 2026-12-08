import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

// The gate needs Google's script; the router wiring is what is under test.
vi.mock('../components/ReCaptchaGate', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

import App from '../App'

describe('unknown URL', () => {
  it('renders the 404 page inside the app', async () => {
    // jsdom has no matchMedia, which the theme switcher reads.
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    window.history.pushState({}, '', '/nope')
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /back to home/i })[0]).toHaveAttribute('href', '/')
  })
})
