import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { RootComponent } from './RootComponent'

vi.mock('@tanstack/react-router', () => ({
  Outlet: () => <p>page body</p>,
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}))
vi.mock('./ThemeSwitcher', () => ({ default: () => <button>Theme</button> }))
vi.mock('../hooks/usePageViewTracking', () => ({ usePageViewTracking: () => {} }))

describe('RootComponent skip link', () => {
  it('is the first focusable element and targets the main region', () => {
    render(<RootComponent />)
    const skip = screen.getByRole('link', { name: 'Skip to content' })
    const focusables = Array.from(document.querySelectorAll('a, button'))
    expect(focusables[0]).toBe(skip)
    expect(skip).toHaveAttribute('href', '#main')
    const main = screen.getByRole('main')
    expect(main).toHaveAttribute('id', 'main')
    expect(main).toHaveAttribute('tabindex', '-1')
  })

  it('moves focus to main when activated', () => {
    render(<RootComponent />)
    fireEvent.click(screen.getByRole('link', { name: 'Skip to content' }))
    expect(screen.getByRole('main')).toHaveFocus()
  })
})
