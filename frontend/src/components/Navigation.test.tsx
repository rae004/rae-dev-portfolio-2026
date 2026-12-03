import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Navigation from './Navigation'

// Navigation only needs Link's rendered output here; a full router isn't
// necessary to assert which links exist.
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    children,
    className,
    onClick,
  }: {
    to: string
    children: React.ReactNode
    className?: string
    onClick?: () => void
  }) => (
    <a href={to} className={className} onClick={onClick}>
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

describe('Navigation landmark', () => {
  it('is a nav landmark labelled Main, keeping the navbar classes', () => {
    render(<Navigation />)
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(nav).toHaveClass('navbar')
  })
})

describe('Navigation mobile menu behaviour', () => {
  const getMenu = () => document.getElementById('mobile-menu') as HTMLElement

  it('starts closed with a real button wired to the menu', () => {
    render(<Navigation />)
    const button = screen.getByRole('button', { name: 'Menu' })
    expect(button.tagName).toBe('BUTTON')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveAttribute('aria-controls', 'mobile-menu')
    expect(getMenu()).toHaveClass('hidden')
  })

  it('opens and closes from the button', () => {
    render(<Navigation />)
    const button = screen.getByRole('button', { name: 'Menu' })
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(getMenu()).not.toHaveClass('hidden')
    expect(button.parentElement).toHaveClass('dropdown-open')
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  it('closes after a link in the menu is chosen', () => {
    render(<Navigation />)
    const button = screen.getByRole('button', { name: 'Menu' })
    fireEvent.click(button)
    fireEvent.click(getMenu().querySelector('a[href="/resume"]') as HTMLElement)
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(getMenu()).toHaveClass('hidden')
  })

  it('closes on Escape and returns focus to the button', () => {
    render(<Navigation />)
    const button = screen.getByRole('button', { name: 'Menu' })
    fireEvent.click(button)
    const link = getMenu().querySelector('a') as HTMLElement
    link.focus()
    fireEvent.keyDown(link, { key: 'Escape' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveFocus()
  })

  it('closes on a press outside the menu', () => {
    render(<Navigation />)
    const button = screen.getByRole('button', { name: 'Menu' })
    fireEvent.click(button)
    fireEvent.pointerDown(document.body)
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  it('stays open on a press inside the menu', () => {
    render(<Navigation />)
    const button = screen.getByRole('button', { name: 'Menu' })
    fireEvent.click(button)
    fireEvent.pointerDown(getMenu())
    expect(button).toHaveAttribute('aria-expanded', 'true')
  })

  it('closes when focus moves outside the menu', () => {
    render(<Navigation />)
    const button = screen.getByRole('button', { name: 'Menu' })
    fireEvent.click(button)
    const link = getMenu().querySelector('a') as HTMLElement
    link.focus()
    fireEvent.blur(link, { relatedTarget: document.body })
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })
})
