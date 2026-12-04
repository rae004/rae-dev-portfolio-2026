import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@tanstack/react-router', () => import('../test/routerMock'))

const features = vi.hoisted(() => ({ blog: false, photos: true }))
vi.mock('../config/features', () => ({ FEATURES: features }))

import NotFoundPage from './NotFoundPage'

describe('NotFoundPage', () => {
  beforeEach(() => {
    features.photos = true
  })

  it('shows the heading and a link home', () => {
    render(<NotFoundPage />)

    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/')
  })

  it('links to the main sections, Photos included while the feature is on', () => {
    render(<NotFoundPage />)

    const hrefs = screen.getAllByRole('link').map(link => link.getAttribute('href'))
    expect(hrefs).toEqual(['/', '/resume', '/projects', '/media', '/photos', '/contact'])
  })

  it('leaves out Photos while the feature is off', () => {
    features.photos = false
    render(<NotFoundPage />)

    expect(screen.queryByRole('link', { name: 'Photos' })).not.toBeInTheDocument()
  })

  it('sets the page title and asks search engines not to index it', () => {
    const { unmount } = render(<NotFoundPage />)

    expect(document.title).toBe('Page not found | Rae Dev Portfolio')
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex')

    unmount()
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull()
  })
})
