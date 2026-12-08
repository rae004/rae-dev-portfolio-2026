import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import type { ReactNode } from 'react'
import ProjectPagination from './ProjectPagination'
import type { ResumeItem, MediaProject } from '../types/wordpress'

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    params,
    children,
    className,
    title,
  }: {
    to: string
    params?: Record<string, string>
    children: ReactNode
    className?: string
    title?: string
  }) => {
    let href = to
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        href = href.replace(`$${k}`, v)
      })
    }
    return (
      <a href={href} className={className} title={title}>
        {children}
      </a>
    )
  },
}))

const makeResume = (id: number, title: string): ResumeItem =>
  ({
    id,
    title: { rendered: title },
    content: { rendered: '', protected: false },
    excerpt: { rendered: '', protected: false },
    related_skills: [],
  }) as unknown as ResumeItem

const makeMedia = (id: number, title: string): MediaProject =>
  ({
    id,
    title: { rendered: title },
    content: { rendered: '', protected: false },
    excerpt: { rendered: '', protected: false },
    project_type: 'Music',
    related_skills: [],
  }) as unknown as MediaProject

const setup = (previousItem: ResumeItem | null, nextItem: ResumeItem | null) =>
  render(
    <ProjectPagination
      previousItem={previousItem}
      nextItem={nextItem}
      backToPath='/resume'
      backToLabel='Back to Resume'
      itemTypePath='resume'
    />
  )

describe('ProjectPagination', () => {
  it('renders previous, back, and next when both items exist', () => {
    setup(makeResume(1, 'Old Job'), makeResume(3, 'New Job'))
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(3)
    expect(links.map(l => l.getAttribute('href'))).toEqual(['/resume/1', '/resume', '/resume/3'])
    expect(screen.getByRole('link', { name: /Previous\D*Old Job/ })).toHaveAttribute(
      'title',
      'Old Job'
    )
    expect(screen.getByRole('link', { name: /Next\D*New Job/ })).toHaveAttribute('title', 'New Job')
    expect(screen.getByRole('link', { name: 'Back to Resume' })).toBeInTheDocument()
  })

  it('renders only previous + back when nextItem is null', () => {
    setup(makeResume(1, 'Old Job'), null)
    expect(screen.getAllByRole('link')).toHaveLength(2)
    expect(screen.getByRole('link', { name: /Previous\D*Old Job/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Next/ })).not.toBeInTheDocument()
  })

  it('renders only next + back when previousItem is null', () => {
    setup(null, makeResume(3, 'New Job'))
    expect(screen.getAllByRole('link')).toHaveLength(2)
    expect(screen.getByRole('link', { name: /Next\D*New Job/ })).toHaveAttribute(
      'href',
      '/resume/3'
    )
    expect(screen.queryByRole('link', { name: /Previous/ })).not.toBeInTheDocument()
  })

  it('renders only back when both items are null', () => {
    setup(null, null)
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Back to Resume' })).toBeInTheDocument()
  })

  it('stacks on small screens and sits in a row from md up', () => {
    const { container } = setup(makeResume(1, 'A'), makeResume(3, 'B'))
    expect(container.firstChild).toHaveClass('flex-col', 'md:flex-row')
    const prev = screen.getByRole('link', { name: /Previous/ })
    expect(prev).toHaveClass('h-auto', 'w-full', 'md:max-w-xs')
  })

  it('draws the Previous and Next labels at full strength (no opacity)', () => {
    setup(makeResume(1, 'A'), makeResume(3, 'B'))
    expect(screen.getByText('← Previous').className).not.toMatch(/opacity/)
    expect(screen.getByText('Next →').className).not.toMatch(/opacity/)
  })

  it('uses the media route for media items and decodes titles', () => {
    render(
      <ProjectPagination
        previousItem={null}
        nextItem={makeMedia(7, 'Album &amp; Single')}
        backToPath='/media'
        backToLabel='Back'
        itemTypePath='media'
      />
    )
    const next = screen.getByRole('link', { name: /Next\D*Album & Single/ })
    expect(next).toHaveAttribute('href', '/media/7')
    expect(next).toHaveAttribute('title', 'Album & Single')
  })
})
