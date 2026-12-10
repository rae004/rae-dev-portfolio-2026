import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { makeMediaProject, makePost, makeSoftwareProject, queryResult } from '../test/fixtures'

vi.mock('@tanstack/react-router', () => import('../test/routerMock'))

// The turntable has its own suite (and pulls in animation + YouTube code).
vi.mock('../components/Turntable', () => ({
  default: () => <div data-testid='turntable' />,
  TURNTABLE_SONGS: [],
}))

// Mutable so one test can switch the blog on.
const features = vi.hoisted(() => ({ blog: false, photos: false }))
vi.mock('../config/features', () => ({ FEATURES: features }))

const useBlogPosts = vi.fn()
const useSoftwareProjects = vi.fn()
const useMediaProjects = vi.fn()
vi.mock('../hooks/useWordPress', () => ({
  useBlogPosts: (...args: unknown[]) => useBlogPosts(...args),
  useSoftwareProjects: (...args: unknown[]) => useSoftwareProjects(...args),
  useMediaProjects: (...args: unknown[]) => useMediaProjects(...args),
}))

import HomePage from './HomePage'

describe('HomePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    features.blog = false
    features.photos = false
    useBlogPosts.mockReturnValue(queryResult({ data: undefined }))
    useSoftwareProjects.mockReturnValue(queryResult({ data: [] }))
    useMediaProjects.mockReturnValue(queryResult({ data: [] }))
  })

  it('renders the hero, turntable and site navigation even with no WordPress content', () => {
    render(<HomePage />)

    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.getByTestId('turntable')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'About' })).toBeInTheDocument()

    const explore = screen.getByRole('heading', { name: 'Explore My Work' }).parentElement!
    const hrefs = within(explore)
      .getAllByRole('link')
      .map(link => link.getAttribute('href'))
    expect(hrefs).toEqual(['/resume', '/projects', '/media', '/contact'])
  })

  it('hides Recent Projects when WordPress returns nothing', () => {
    render(<HomePage />)

    expect(screen.queryByRole('heading', { name: 'Recent Projects' })).not.toBeInTheDocument()
  })

  it('hides Recent Projects when the requests fail (data stays undefined)', () => {
    useSoftwareProjects.mockReturnValue(queryResult({ error: new Error('down') }))
    useMediaProjects.mockReturnValue(queryResult({ error: new Error('down') }))

    render(<HomePage />)

    expect(screen.queryByRole('heading', { name: 'Recent Projects' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Explore My Work' })).toBeInTheDocument()
  })

  it('features at most two software and two media projects', () => {
    useSoftwareProjects.mockReturnValue(
      queryResult({
        data: [1, 2, 3].map(id =>
          makeSoftwareProject({ id, title: { rendered: `Software ${id}` } })
        ),
      })
    )
    useMediaProjects.mockReturnValue(
      queryResult({
        data: [1, 2, 3].map(id => makeMediaProject({ id, title: { rendered: `Media ${id}` } })),
      })
    )

    render(<HomePage />)

    expect(screen.getByRole('heading', { name: 'Recent Projects' })).toBeInTheDocument()
    expect(screen.getByText('Software 1')).toBeInTheDocument()
    expect(screen.getByText('Software 2')).toBeInTheDocument()
    expect(screen.queryByText('Software 3')).not.toBeInTheDocument()
    expect(screen.getByText('Media 2')).toBeInTheDocument()
    expect(screen.queryByText('Media 3')).not.toBeInTheDocument()
  })

  it('shows only the software column when there are no media projects', () => {
    useSoftwareProjects.mockReturnValue(queryResult({ data: [makeSoftwareProject()] }))

    render(<HomePage />)

    expect(screen.getByRole('heading', { name: /software projects/i })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /media projects/i })).not.toBeInTheDocument()
  })

  it('shows plain-text, decoded teasers rather than raw WordPress HTML', () => {
    useSoftwareProjects.mockReturnValue(
      queryResult({
        data: [
          makeSoftwareProject({
            title: { rendered: 'Build &amp; Deploy' },
            excerpt: { rendered: '<p>A <strong>CDK</strong> pipeline</p>', protected: false },
          }),
        ],
      })
    )

    render(<HomePage />)

    expect(screen.getByText('Build & Deploy')).toBeInTheDocument()
    expect(screen.getByText(/A CDK pipeline/)).toBeInTheDocument()
    expect(screen.queryByText(/<strong>/)).not.toBeInTheDocument()
  })

  it('truncates long excerpts to 120 characters', () => {
    useMediaProjects.mockReturnValue(
      queryResult({
        data: [
          makeMediaProject({
            excerpt: { rendered: `<p>${'x'.repeat(300)}</p>`, protected: false },
          }),
        ],
      })
    )

    render(<HomePage />)

    expect(screen.getByText(`${'x'.repeat(120)}...`)).toBeInTheDocument()
  })

  it('uses placeholder teasers when a project has no excerpt', () => {
    useSoftwareProjects.mockReturnValue(
      queryResult({
        data: [makeSoftwareProject({ excerpt: { rendered: '', protected: false } })],
      })
    )
    useMediaProjects.mockReturnValue(
      queryResult({ data: [makeMediaProject({ excerpt: { rendered: '', protected: false } })] })
    )

    render(<HomePage />)

    expect(screen.getByText('Explore this software project...')).toBeInTheDocument()
    expect(screen.getByText('Discover this media project...')).toBeInTheDocument()
  })

  it('links each project card to that project, and names the project in the link', () => {
    useSoftwareProjects.mockReturnValue(
      queryResult({
        data: [makeSoftwareProject({ id: 11, title: { rendered: 'Portfolio &amp; CMS' } })],
      })
    )
    useMediaProjects.mockReturnValue(
      queryResult({
        data: [makeMediaProject({ id: 22, title: { rendered: 'Live at the Ritz' } })],
      })
    )

    render(<HomePage />)

    expect(screen.getByRole('link', { name: 'Learn More about Portfolio & CMS' })).toHaveAttribute(
      'href',
      '/projects/software-11'
    )
    expect(screen.getByRole('link', { name: 'Learn More about Live at the Ritz' })).toHaveAttribute(
      'href',
      '/media/media-22'
    )
    expect(screen.queryByRole('link', { name: 'Learn More' })).not.toBeInTheDocument()
  })

  it('names each post in its "Read More" link when the blog is on', () => {
    features.blog = true
    useBlogPosts.mockReturnValue(
      queryResult({ data: [makePost({ title: { rendered: 'Hello world' } })] })
    )

    render(<HomePage />)

    expect(screen.getByRole('link', { name: 'Read More about Hello world' })).toBeInTheDocument()
  })

  describe('photos feature flag', () => {
    const exploreHrefs = () => {
      const explore = screen.getByRole('heading', { name: 'Explore My Work' }).parentElement!
      return within(explore)
        .getAllByRole('link')
        .map(link => link.getAttribute('href'))
    }

    it('offers no Photos link while the feature is off', () => {
      render(<HomePage />)

      expect(exploreHrefs()).toEqual(['/resume', '/projects', '/media', '/contact'])
      expect(screen.queryByRole('link', { name: 'Photos' })).not.toBeInTheDocument()
    })

    it('adds a Photos link after Media Projects once the feature is on', () => {
      features.photos = true

      render(<HomePage />)

      expect(exploreHrefs()).toEqual(['/resume', '/projects', '/media', '/photos', '/contact'])
    })
  })

  describe('blog feature flag', () => {
    it('does not fetch or show posts while the blog is switched off', () => {
      useBlogPosts.mockReturnValue(queryResult({ data: [makePost()] }))

      render(<HomePage />)

      expect(useBlogPosts).toHaveBeenCalledWith(expect.anything(), { enabled: false })
      expect(screen.queryByRole('heading', { name: 'Latest Posts' })).not.toBeInTheDocument()
    })

    it('shows up to three latest posts once the blog is switched on', () => {
      features.blog = true
      useBlogPosts.mockReturnValue(
        queryResult({
          data: [1, 2, 3, 4].map(id => makePost({ id, title: { rendered: `Post ${id}` } })),
        })
      )

      render(<HomePage />)

      expect(useBlogPosts).toHaveBeenCalledWith(expect.anything(), { enabled: true })
      expect(screen.getByRole('heading', { name: 'Latest Posts' })).toBeInTheDocument()
      expect(screen.getByText('Post 3')).toBeInTheDocument()
      expect(screen.queryByText('Post 4')).not.toBeInTheDocument()
    })
  })
})
