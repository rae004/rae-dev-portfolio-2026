import { describe, it, expect, beforeEach, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { makeResume, makeSkill, queryResult } from '../test/fixtures'
import { navigate, useParams } from '../test/routerMock'

vi.mock('@tanstack/react-router', () => import('../test/routerMock'))

const useResumeItem = vi.fn()
const useResumeItems = vi.fn()
const useSkills = vi.fn()
vi.mock('../hooks/useWordPress', () => ({
  useResumeItem: (...args: unknown[]) => useResumeItem(...args),
  useResumeItems: (...args: unknown[]) => useResumeItems(...args),
  useSkills: (...args: unknown[]) => useSkills(...args),
}))

import ResumeDetailPage from './ResumeDetailPage'

// Publish dates deliberately disagree with job order: the middle role was added
// to WordPress last, as happens when an older job is written up later (#415).
const newest = makeResume({ id: 3, title: { rendered: 'Newest Role' }, date: '2024-06-01' })
const middle = makeResume({ id: 2, title: { rendered: 'Middle Role' }, date: '2026-12-07' })
const oldest = makeResume({ id: 1, title: { rendered: 'Oldest Role' }, date: '2020-06-01' })

describe('ResumeDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useParams.mockReturnValue({ slug: 'resume-2' })
    useResumeItem.mockReturnValue(queryResult({ data: middle }))
    // Job-date order, as the API returns it: the page must keep it as is.
    useResumeItems.mockReturnValue(queryResult({ data: [newest, middle, oldest] }))
    useSkills.mockReturnValue(queryResult({ data: [] }))
  })

  it('replaces an old numeric-ID URL with the slug URL, and leaves a slug URL alone', () => {
    useParams.mockReturnValue({ slug: '2' })
    render(<ResumeDetailPage />)
    expect(useResumeItem).toHaveBeenCalledWith('2')
    expect(navigate).toHaveBeenCalledWith({
      to: '/resume/$slug',
      params: { slug: 'resume-2' },
      replace: true,
    })

    cleanup()
    navigate.mockClear()
    useParams.mockReturnValue({ slug: 'resume-2' })
    render(<ResumeDetailPage />)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('titles the document with the item once loaded, and the site name before', () => {
    render(<ResumeDetailPage />)
    expect(document.title).toBe('Middle Role | Rae Dev Portfolio')
    cleanup()
    useResumeItem.mockReturnValue(queryResult({ isLoading: true }))
    render(<ResumeDetailPage />)
    expect(document.title).toBe('Rae Dev Portfolio')
  })

  it('loads the resume item named by the route param', () => {
    render(<ResumeDetailPage />)

    expect(useResumeItem).toHaveBeenCalledWith('resume-2')
  })

  it('shows a spinner while the item loads', () => {
    useResumeItem.mockReturnValue(queryResult({ isLoading: true }))

    const { container } = render(<ResumeDetailPage />)

    expect(container.querySelector('.loading-spinner')).toBeInTheDocument()
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })

  it.each([
    ['the request fails', queryResult({ error: new Error('404') })],
    ['the item does not exist', queryResult({ data: undefined })],
  ])('shows a not-found message with a way back when %s', (_case, result) => {
    useResumeItem.mockReturnValue(result)

    render(<ResumeDetailPage />)

    expect(screen.getByText(/resume item not found or could not be loaded/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Resume' })).toHaveAttribute('href', '/resume')
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(trail).getByText('Not found')).toHaveAttribute('aria-current', 'page')
  })

  it('renders the title, date range, breadcrumbs and body content', () => {
    useResumeItem.mockReturnValue(
      queryResult({
        data: makeResume({
          id: 2,
          title: { rendered: 'R&amp;D Engineer' },
          content: { rendered: '<p>Built <strong>great</strong> things</p>', protected: false },
          employment_dates: {
            start_date: 'Jan 2020',
            end_date: 'Dec 2022',
            currently_employed: false,
            start_date_raw: '2020-01-01',
            end_date_raw: '2022-12-01',
            formatted_range: 'Jan 2020 - Dec 2022',
          },
        }),
      })
    )

    render(<ResumeDetailPage />)

    // HTML entities from WordPress are decoded in the heading.
    expect(screen.getByRole('heading', { level: 1, name: 'R&D Engineer' })).toBeInTheDocument()
    expect(screen.getByText('Jan 2020 - Dec 2022')).toBeInTheDocument()
    expect(screen.getByText('great').tagName).toBe('STRONG')
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Resume' })).toHaveAttribute('href', '/resume')
  })

  it('shows explicitly related skills grouped by category', () => {
    useResumeItem.mockReturnValue(
      queryResult({
        data: makeResume({
          id: 2,
          related_skills: [
            makeSkill({ id: 1, skills_type: 'Cloud & DevOps', skills_value: 'AWS' }),
            makeSkill({ id: 2, skills_type: 'Languages & Frameworks', skills_value: 'Python' }),
          ],
        }),
      })
    )

    render(<ResumeDetailPage />)

    expect(screen.getByRole('heading', { name: 'Related Skills' })).toBeInTheDocument()
    expect(screen.getByText('Cloud & DevOps')).toBeInTheDocument()
    expect(screen.getByText('AWS')).toBeInTheDocument()
    expect(screen.getByText('Python')).toBeInTheDocument()
  })

  it('falls back to matching skills mentioned in the content when none are linked', () => {
    useResumeItem.mockReturnValue(
      queryResult({
        data: makeResume({
          id: 2,
          content: { rendered: '<p>Deployed workloads with Docker.</p>', protected: false },
        }),
      })
    )
    useSkills.mockReturnValue(
      queryResult({
        data: [
          makeSkill({ id: 1, skills_value: 'Docker', title: { rendered: 'Docker' } }),
          makeSkill({ id: 2, skills_value: 'Kubernetes', title: { rendered: 'Kubernetes' } }),
        ],
      })
    )

    render(<ResumeDetailPage />)

    expect(screen.getByRole('heading', { name: 'Related Skills' })).toBeInTheDocument()
    expect(screen.getByText('Docker', { selector: ':not(p)' })).toBeInTheDocument()
    expect(screen.queryByText('Kubernetes')).not.toBeInTheDocument()
  })

  it('hides the Related Skills section when there are none', () => {
    render(<ResumeDetailPage />)

    expect(screen.queryByRole('heading', { name: 'Related Skills' })).not.toBeInTheDocument()
  })

  it('asks for the navigation list in job-date order', () => {
    render(<ResumeDetailPage />)

    expect(useResumeItems).toHaveBeenCalledWith(expect.objectContaining({ orderby: 'job_date' }))
  })

  it('links to the neighbouring items in job-date order, not publish-date order', () => {
    render(<ResumeDetailPage />)

    // Previous is the earlier job, Next is the later one.
    expect(screen.getByRole('link', { name: /Previous\s*Oldest Role/ })).toHaveAttribute(
      'href',
      '/resume/resume-1'
    )
    expect(screen.getByRole('link', { name: /Next →\s*Newest Role/ })).toHaveAttribute(
      'href',
      '/resume/resume-3'
    )
  })

  it('has no next link on the newest item', () => {
    useParams.mockReturnValue({ slug: 'resume-3' })
    useResumeItem.mockReturnValue(queryResult({ data: newest }))

    render(<ResumeDetailPage />)

    expect(screen.getByRole('link', { name: /Previous\s*Middle Role/ })).toHaveAttribute(
      'href',
      '/resume/resume-2'
    )
    expect(screen.queryByRole('link', { name: /Next →/ })).not.toBeInTheDocument()
  })

  it('still renders the item while the list used for navigation is unavailable', () => {
    useResumeItems.mockReturnValue(queryResult({ data: undefined }))

    render(<ResumeDetailPage />)

    expect(screen.getByRole('heading', { level: 1, name: 'Middle Role' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /newest role/i })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Resume' })).toHaveAttribute('href', '/resume')
  })
})
