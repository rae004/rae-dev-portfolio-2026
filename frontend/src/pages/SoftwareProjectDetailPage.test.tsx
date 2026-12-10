import { describe, it, expect, beforeEach, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { SoftwareProject } from '../types/wordpress'
import { makeSkill, makeSoftwareProject, queryResult } from '../test/fixtures'
import { navigate, useParams } from '../test/routerMock'

vi.mock('@tanstack/react-router', () => import('../test/routerMock'))

const useSoftwareProject = vi.fn()
const useSoftwareProjects = vi.fn()
vi.mock('../hooks/useWordPress', () => ({
  useSoftwareProject: (...args: unknown[]) => useSoftwareProject(...args),
  useSoftwareProjects: (...args: unknown[]) => useSoftwareProjects(...args),
}))

import SoftwareProjectDetailPage from './SoftwareProjectDetailPage'
import { WordPressAPIError } from '../services/wordpress'

const first = makeSoftwareProject({ id: 1, title: { rendered: 'First App' } })
const second = makeSoftwareProject({ id: 2, title: { rendered: 'Second App' } })
const third = makeSoftwareProject({ id: 3, title: { rendered: 'Third App' } })

describe('SoftwareProjectDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useParams.mockReturnValue({ slug: 'software-2' })
    useSoftwareProject.mockReturnValue(queryResult({ data: second }))
    useSoftwareProjects.mockReturnValue(queryResult({ data: [first, second, third] }))
  })

  it('replaces an old numeric-ID URL with the slug URL, and leaves a slug URL alone', () => {
    useParams.mockReturnValue({ slug: '2' })
    render(<SoftwareProjectDetailPage />)
    expect(useSoftwareProject).toHaveBeenCalledWith('2')
    expect(navigate).toHaveBeenCalledWith({
      to: '/projects/$slug',
      params: { slug: 'software-2' },
      replace: true,
    })

    cleanup()
    navigate.mockClear()
    useParams.mockReturnValue({ slug: 'software-2' })
    render(<SoftwareProjectDetailPage />)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('titles the document with the project once loaded', () => {
    render(<SoftwareProjectDetailPage />)
    expect(document.title).toBe('Second App | Rae Dev Portfolio')
  })

  it('loads the project named by the route param', () => {
    render(<SoftwareProjectDetailPage />)

    expect(useSoftwareProject).toHaveBeenCalledWith('software-2')
  })

  it('shows a loading message while the project loads', () => {
    useSoftwareProject.mockReturnValue(queryResult({ isLoading: true }))

    render(<SoftwareProjectDetailPage />)

    expect(screen.getByText('Loading project details...')).toBeInTheDocument()
  })

  it('shows the API error with a way back to the list', () => {
    useSoftwareProject.mockReturnValue(queryResult({ error: new Error('Invalid post ID.') }))

    render(<SoftwareProjectDetailPage />)

    expect(screen.getByText('Invalid post ID.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to projects/i })).toHaveAttribute(
      'href',
      '/projects'
    )
  })

  it('shows a plain not-found message when the API says 404', () => {
    useSoftwareProject.mockReturnValue(
      queryResult({ error: new WordPressAPIError('Invalid post ID.', 'rest_post_invalid_id', 404) })
    )

    render(<SoftwareProjectDetailPage />)

    expect(screen.getByText('Software project not found.')).toBeInTheDocument()
    expect(screen.queryByText('Invalid post ID.')).not.toBeInTheDocument()
  })

  it('shows a not-found message when there is no project and no error', () => {
    useSoftwareProject.mockReturnValue(queryResult({ data: undefined }))

    render(<SoftwareProjectDetailPage />)

    expect(screen.getByText('Software project not found.')).toBeInTheDocument()
  })

  it('shows a Home › Projects › title breadcrumb', () => {
    render(<SoftwareProjectDetailPage />)

    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(trail).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(within(trail).getByRole('link', { name: 'Projects' })).toHaveAttribute(
      'href',
      '/projects'
    )
    expect(within(trail).getByText('Second App')).toHaveAttribute('aria-current', 'page')
  })

  it('keeps the breadcrumb on the not-found page', () => {
    useSoftwareProject.mockReturnValue(queryResult({ data: undefined }))

    render(<SoftwareProjectDetailPage />)

    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(trail).getByRole('link', { name: 'Projects' })).toHaveAttribute(
      'href',
      '/projects'
    )
    expect(within(trail).getByText('Not found')).toHaveAttribute('aria-current', 'page')
  })

  it('renders the decoded title, state badge and release date', () => {
    useSoftwareProject.mockReturnValue(
      queryResult({
        data: makeSoftwareProject({
          id: 2,
          title: { rendered: 'Tom &amp; Jerry' },
          project_state: 'Completed',
          project_release_date: '2025-03-15',
        }),
      })
    )

    render(<SoftwareProjectDetailPage />)

    expect(screen.getByRole('heading', { level: 1, name: 'Tom & Jerry' })).toBeInTheDocument()
    expect(screen.getAllByText('Completed').length).toBeGreaterThan(0)
    expect(screen.getByText(/^Released:/)).toHaveTextContent('2025')
  })

  it('links out to the demo and repository when their URLs are valid', () => {
    useSoftwareProject.mockReturnValue(
      queryResult({
        data: makeSoftwareProject({
          id: 2,
          project_demo_link: 'https://demo.example.com',
          project_repo_link: 'https://github.com/example/repo',
        }),
      })
    )

    render(<SoftwareProjectDetailPage />)

    // Exactly one demo link: the header button.
    const demoLinks = screen.getAllByRole('link', { name: /live demo/i })
    expect(demoLinks).toHaveLength(1)
    demoLinks.forEach(demo => {
      expect(demo).toHaveAttribute('href', 'https://demo.example.com')
      expect(demo).toHaveAttribute('target', '_blank')
      expect(demo).toHaveAttribute('rel', 'noopener noreferrer')
    })
    screen.getAllByRole('link', { name: /view code/i }).forEach(repo => {
      expect(repo).toHaveAttribute('href', 'https://github.com/example/repo')
    })
    expect(screen.getAllByRole('link', { name: /view code/i }).length).toBeGreaterThan(0)
  })

  it('does not render header link buttons for malformed or unsafe URLs', () => {
    useSoftwareProject.mockReturnValue(
      queryResult({
        data: makeSoftwareProject({
          id: 2,
          project_demo_link: 'not a url',
          project_repo_link: null,
        }),
      })
    )

    render(<SoftwareProjectDetailPage />)

    expect(screen.queryByRole('link', { name: /live demo/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /view code/i })).not.toBeInTheDocument()
  })

  it('shows every related skill grouped by category', () => {
    useSoftwareProject.mockReturnValue(
      queryResult({
        data: makeSoftwareProject({
          id: 2,
          related_skills: [
            makeSkill({ id: 1, skills_type: 'Languages & Frameworks', skills_value: 'React' }),
            makeSkill({ id: 2, skills_type: 'Cloud & DevOps', skills_value: 'CDK' }),
          ],
        }),
      })
    )

    render(<SoftwareProjectDetailPage />)

    expect(screen.getByRole('heading', { name: 'Technologies & Skills' })).toBeInTheDocument()
    expect(screen.getByText('Languages & Frameworks')).toBeInTheDocument()
    expect(screen.getByText('React')).toBeInTheDocument()
    expect(screen.getByText('CDK')).toBeInTheDocument()
  })

  it('puts the skills card in the sidebar, below the Live Demo / View Code card', () => {
    useSoftwareProject.mockReturnValue(
      queryResult({
        data: makeSoftwareProject({
          id: 2,
          project_demo_link: 'https://demo.example.com',
          related_skills: [makeSkill({ id: 5, skills_type: 'Front-end', skills_value: 'React' })],
        }),
      })
    )

    render(<SoftwareProjectDetailPage />)

    const skills = screen.getByRole('heading', { name: 'Technologies & Skills' })
    const demo = screen.getByRole('link', { name: /live demo/i })
    // Same sidebar column as the links card, after it; not in the main column
    expect(skills.closest('.lg\\:col-span-1')).toBe(demo.closest('.lg\\:col-span-1'))
    expect(skills.closest('.lg\\:col-span-1')).not.toBeNull()
    expect(demo.compareDocumentPosition(skills) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(skills.closest('.lg\\:col-span-2')).toBeNull()
  })

  it('hides the skills section when the project has none', () => {
    render(<SoftwareProjectDetailPage />)

    expect(screen.queryByRole('heading', { name: 'Technologies & Skills' })).not.toBeInTheDocument()
  })

  it('shows the project gallery, below the project card, with the skills after it in the sidebar', () => {
    useSoftwareProject.mockReturnValue(
      queryResult({
        data: makeSoftwareProject({
          id: 2,
          title: { rendered: 'Second App' },
          gallery: [1, 2].map(n => ({
            id: 100 + n,
            url: `https://media.test/full-${n}.jpg`,
            thumbnail_url: `https://media.test/thumb-${n}.jpg`,
            alt: `Screenshot ${n}`,
          })),
          related_skills: [makeSkill({ id: 5, skills_type: 'Front-end', skills_value: 'React' })],
        }),
      })
    )

    render(<SoftwareProjectDetailPage />)

    const gallery = screen.getByRole('heading', { name: 'Project Gallery' })
    const skills = screen.getByRole('heading', { name: 'Technologies & Skills' })
    expect(
      screen.getByRole('button', { name: 'View image 1 of 2: Screenshot 1' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'View image 2 of 2: Screenshot 2' })
    ).toBeInTheDocument()
    expect(gallery.compareDocumentPosition(skills) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  describe('the image viewer', () => {
    const galleryOf = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        id: 100 + i + 1,
        url: `https://media.test/full-${i + 1}.jpg`,
        thumbnail_url: `https://media.test/thumb-${i + 1}.jpg`,
        alt: `Screenshot ${i + 1}`,
      }))
    const project = (extra: Partial<SoftwareProject>) =>
      queryResult({
        data: makeSoftwareProject({ id: 2, title: { rendered: 'Second App' }, ...extra }),
      })
    const shown = () => screen.getByRole('dialog').querySelector('img') as HTMLImageElement

    it('pages from the featured image into the gallery, in one viewer', () => {
      useSoftwareProject.mockReturnValue(
        project({ featured_image_url: 'https://media.test/featured.jpg', gallery: galleryOf(2) })
      )
      render(<SoftwareProjectDetailPage />)

      fireEvent.click(screen.getByRole('button', { name: /View the Second App screenshot/ }))
      expect(screen.getByRole('dialog', { name: 'Image 1 of 3' })).toBeInTheDocument()
      expect(shown()).toHaveAttribute('src', 'https://media.test/featured.jpg')

      fireEvent.click(screen.getByRole('button', { name: 'Next image' }))
      expect(screen.getByRole('dialog', { name: 'Image 2 of 3' })).toBeInTheDocument()
      expect(shown()).toHaveAttribute('src', 'https://media.test/full-1.jpg')
    })

    it('opens a gallery image at its place after the featured image, and pages back to it', () => {
      useSoftwareProject.mockReturnValue(
        project({ featured_image_url: 'https://media.test/featured.jpg', gallery: galleryOf(2) })
      )
      render(<SoftwareProjectDetailPage />)

      fireEvent.click(screen.getByRole('button', { name: 'View image 2 of 2: Screenshot 2' }))
      expect(screen.getByRole('dialog', { name: 'Image 3 of 3' })).toBeInTheDocument()
      expect(shown()).toHaveAttribute('src', 'https://media.test/full-2.jpg')

      fireEvent.click(screen.getByRole('button', { name: 'Previous image' }))
      fireEvent.click(screen.getByRole('button', { name: 'Previous image' }))
      expect(shown()).toHaveAttribute('src', 'https://media.test/featured.jpg')
    })

    it('numbers the gallery from 1 when there is no featured image', () => {
      useSoftwareProject.mockReturnValue(project({ gallery: galleryOf(2) }))
      render(<SoftwareProjectDetailPage />)

      fireEvent.click(screen.getByRole('button', { name: 'View image 1 of 2: Screenshot 1' }))

      expect(screen.getByRole('dialog', { name: 'Image 1 of 2' })).toBeInTheDocument()
      expect(shown()).toHaveAttribute('src', 'https://media.test/full-1.jpg')
    })

    it('shows no arrows when the featured image is the only image', () => {
      useSoftwareProject.mockReturnValue(
        project({ featured_image_url: 'https://media.test/featured.jpg' })
      )
      render(<SoftwareProjectDetailPage />)

      fireEvent.click(screen.getByRole('button', { name: /View the Second App screenshot/ }))

      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Next image' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Previous image' })).not.toBeInTheDocument()
    })

    it('closes and returns focus to the image that opened it', () => {
      useSoftwareProject.mockReturnValue(project({ gallery: galleryOf(2) }))
      render(<SoftwareProjectDetailPage />)

      const opener = screen.getByRole('button', { name: 'View image 2 of 2: Screenshot 2' })
      fireEvent.click(opener)
      fireEvent.click(screen.getByRole('button', { name: 'Close image viewer' }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(opener).toHaveFocus()
    })
  })

  it('hides the gallery when the project has none, or the API does not return one yet', () => {
    useSoftwareProject.mockReturnValue(
      queryResult({ data: makeSoftwareProject({ id: 2, gallery: [] }) })
    )
    const { unmount } = render(<SoftwareProjectDetailPage />)
    expect(screen.queryByRole('heading', { name: 'Project Gallery' })).not.toBeInTheDocument()
    unmount()

    useSoftwareProject.mockReturnValue(queryResult({ data: second }))
    render(<SoftwareProjectDetailPage />)
    expect(screen.queryByRole('heading', { name: 'Project Gallery' })).not.toBeInTheDocument()
  })

  it('puts compact Previous / Next in the title row and the full set in the footer', () => {
    render(<SoftwareProjectDetailPage />)

    const header = screen.getByRole('navigation', { name: 'Previous and next project' })
    expect(within(header).getByRole('link', { name: /previous.*first app/i })).toHaveAttribute(
      'href',
      '/projects/software-1'
    )
    expect(within(header).getByRole('link', { name: /next.*third app/i })).toHaveAttribute(
      'href',
      '/projects/software-3'
    )
    expect(within(header).getByRole('link', { name: /previous/i })).toHaveClass('btn-sm')

    // Footer: Previous, Back, Next
    expect(screen.getAllByRole('link', { name: /previous/i })).toHaveLength(2)
    expect(screen.getAllByRole('link', { name: /next/i })).toHaveLength(2)
    expect(screen.getByRole('link', { name: 'Back to Projects' })).toHaveAttribute(
      'href',
      '/projects'
    )
  })

  it('offers only "next" on the first project and only "previous" on the last', () => {
    useParams.mockReturnValue({ slug: 'software-1' })
    useSoftwareProject.mockReturnValue(queryResult({ data: first }))
    const { unmount } = render(<SoftwareProjectDetailPage />)

    expect(screen.queryByRole('link', { name: /previous/i })).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /next.*second app/i })).toHaveLength(2)
    unmount()

    useParams.mockReturnValue({ slug: 'software-3' })
    useSoftwareProject.mockReturnValue(queryResult({ data: third }))
    render(<SoftwareProjectDetailPage />)

    expect(screen.queryByRole('link', { name: /next/i })).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /previous.*second app/i })).toHaveLength(2)
  })

  it('no longer has the sidebar "Navigate Projects" card', () => {
    render(<SoftwareProjectDetailPage />)

    expect(screen.queryByText('Navigate Projects')).not.toBeInTheDocument()
  })

  it('shows Live Demo and View Code in the sidebar, not the title row', () => {
    useSoftwareProject.mockReturnValue(
      queryResult({
        data: makeSoftwareProject({
          id: 2,
          project_demo_link: 'https://demo.example.com',
          project_repo_link: 'https://github.com/example/app',
        }),
      })
    )
    render(<SoftwareProjectDetailPage />)

    const demo = screen.getByRole('link', { name: /live demo/i })
    const code = screen.getByRole('link', { name: /view code/i })
    expect(demo).toHaveAttribute('href', 'https://demo.example.com')
    expect(code).toHaveAttribute('href', 'https://github.com/example/app')
    expect(demo.closest('.card')).not.toBeNull()
  })

  it('omits project navigation when the project is not in the loaded list', () => {
    useSoftwareProjects.mockReturnValue(queryResult({ data: [first, third] }))

    render(<SoftwareProjectDetailPage />)

    expect(screen.queryByRole('link', { name: /previous|next/i })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Projects' })).toHaveAttribute(
      'href',
      '/projects'
    )
  })

  it('omits project navigation while the list is still loading', () => {
    useSoftwareProjects.mockReturnValue(queryResult({ isLoading: true }))

    render(<SoftwareProjectDetailPage />)

    expect(screen.queryByRole('link', { name: /previous|next/i })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Second App' })).toBeInTheDocument()
  })
})
