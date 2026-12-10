import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'

vi.mock('@tanstack/react-router', () => import('../test/routerMock'))

import Breadcrumbs from './Breadcrumbs'

const structuredData = () => {
  const script = document.head.querySelector('script[type="application/ld+json"][data-breadcrumbs]')
  return script ? JSON.parse(script.textContent ?? '') : null
}

describe('Breadcrumbs', () => {
  it('is a navigation landmark labelled Breadcrumb', () => {
    render(<Breadcrumbs items={[{ label: 'Resume' }]} />)

    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument()
  })

  it('puts Home first on its own, then the given items in order', () => {
    render(<Breadcrumbs items={[{ label: 'Photos', to: '/photos' }, { label: 'Family' }]} />)

    const crumbs = screen.getAllByRole('listitem').map(item => item.textContent)
    expect(crumbs).toEqual(['Home', 'Photos', 'Family'])
  })

  it('links every crumb but the last, which is the current page', () => {
    render(<Breadcrumbs items={[{ label: 'Photos', to: '/photos' }, { label: 'Family' }]} />)

    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(trail).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(within(trail).getByRole('link', { name: 'Photos' })).toHaveAttribute('href', '/photos')
    expect(within(trail).queryByRole('link', { name: 'Family' })).not.toBeInTheDocument()
    expect(within(trail).getByText('Family')).toHaveAttribute('aria-current', 'page')
    expect(within(trail).getAllByText(/./, { selector: '[aria-current]' })).toHaveLength(1)
  })

  it('does not link the last crumb even when it has a path', () => {
    render(<Breadcrumbs items={[{ label: 'Resume', to: '/resume' }]} />)

    expect(screen.queryByRole('link', { name: 'Resume' })).not.toBeInTheDocument()
    expect(screen.getByText('Resume')).toHaveAttribute('aria-current', 'page')
  })

  describe('structured data', () => {
    it('adds a BreadcrumbList with absolute URLs, and none for the current page', () => {
      render(<Breadcrumbs items={[{ label: 'Photos', to: '/photos' }, { label: 'Family' }]} />)

      expect(structuredData()).toEqual({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${window.location.origin}/` },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Photos',
            item: `${window.location.origin}/photos`,
          },
          { '@type': 'ListItem', position: 3, name: 'Family' },
        ],
      })
    })

    it('removes it on unmount', () => {
      const { unmount } = render(<Breadcrumbs items={[{ label: 'Resume' }]} />)
      expect(structuredData()).not.toBeNull()

      unmount()

      expect(structuredData()).toBeNull()
    })

    it('replaces it when the trail changes, leaving one script', () => {
      const { rerender } = render(<Breadcrumbs items={[{ label: 'Not found' }]} />)

      rerender(<Breadcrumbs items={[{ label: 'First App' }]} />)

      expect(document.head.querySelectorAll('script[data-breadcrumbs]')).toHaveLength(1)
      expect(structuredData().itemListElement[1].name).toBe('First App')
    })

    it('keeps titles with quotes and angle brackets valid JSON', () => {
      render(<Breadcrumbs items={[{ label: 'A "quoted" </script> title' }]} />)

      expect(structuredData().itemListElement[1].name).toBe('A "quoted" </script> title')
    })
  })
})
