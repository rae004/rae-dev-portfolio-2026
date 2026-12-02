import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Navigation from './Navigation'

// Navigation only needs Link's rendered output here; a full router isn't
// necessary to assert which links exist.
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    children,
    className,
  }: {
    to: string
    children: React.ReactNode
    className?: string
  }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}))

vi.mock('./ThemeSwitcher', () => ({ default: () => null }))

const featuresMock = vi.hoisted(() => ({ FEATURES: { blog: false, photos: false } }))
vi.mock('../config/features', () => featuresMock)

describe('Navigation feature flags', () => {
  it('hides the Blog links while the blog feature is off', () => {
    featuresMock.FEATURES.blog = false
    render(<Navigation />)
    expect(screen.queryByRole('link', { name: 'Blog' })).toBeNull()
    // The rest of the nav is intact (mobile + desktop menus).
    expect(screen.getAllByRole('link', { name: 'Contact' }).length).toBeGreaterThan(0)
  })

  it('shows the Blog links when the feature is on', () => {
    featuresMock.FEATURES.blog = true
    render(<Navigation />)
    expect(screen.getAllByRole('link', { name: 'Blog' }).length).toBeGreaterThan(0)
  })

  it('hides the Photos links while the photos feature is off', () => {
    featuresMock.FEATURES.photos = false
    render(<Navigation />)
    expect(screen.queryByRole('link', { name: 'Photos' })).toBeNull()
    expect(screen.getAllByRole('link', { name: 'Media' }).length).toBeGreaterThan(0)
  })

  it('shows a Photos link in both the mobile and desktop menus when the feature is on', () => {
    featuresMock.FEATURES.photos = true
    render(<Navigation />)
    const links = screen.getAllByRole('link', { name: 'Photos' })
    expect(links).toHaveLength(2)
    links.forEach(link => expect(link).toHaveAttribute('href', '/photos'))
  })

  it('places Photos straight after Media', () => {
    featuresMock.FEATURES.photos = true
    featuresMock.FEATURES.blog = false
    render(<Navigation />)
    const names = screen.getAllByRole('link').map(link => link.textContent)
    const firstMedia = names.indexOf('Media')
    expect(names[firstMedia + 1]).toBe('Photos')
  })
})

describe('Navigation mobile menu button', () => {
  it('has an accessible name, since it shows only an icon', () => {
    render(<Navigation />)

    const button = screen.getByRole('button', { name: 'Menu' })
    expect(button.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})
