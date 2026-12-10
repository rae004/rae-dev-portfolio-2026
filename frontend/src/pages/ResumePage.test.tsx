import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { makeResume, makeSkill, queryResult } from '../test/fixtures'
import type { ResumeItem, SkillItem } from '../types/wordpress'

vi.mock('@tanstack/react-router', () => import('../test/routerMock'))

const useResumeItemPages = vi.fn()
const useSkills = vi.fn()
vi.mock('../hooks/useWordPress', () => ({
  useResumeItemPages: (...args: unknown[]) => useResumeItemPages(...args),
  useSkills: (...args: unknown[]) => useSkills(...args),
}))

import ResumePage from './ResumePage'

const fetchNextPage = vi.fn()

/** Shape of the paged resume query, as far as the page reads it. */
const resumePages = (
  state: {
    pages?: ResumeItem[][]
    isLoading?: boolean
    error?: Error | null
    hasNextPage?: boolean
    isFetchingNextPage?: boolean
  } = {}
) => ({
  data: state.pages
    ? { pages: state.pages, pageParams: state.pages.map((_, i) => i + 1) }
    : undefined,
  isLoading: state.isLoading ?? false,
  error: state.error ?? null,
  hasNextPage: state.hasNextPage ?? false,
  isFetchingNextPage: state.isFetchingNextPage ?? false,
  fetchNextPage,
})

// WordPress reports a current role with end_date "Present" and no raw end date.
const employment = (start: string, end: string | null, range: string) => ({
  start_date: start,
  end_date: end ?? 'Present',
  currently_employed: end === null,
  start_date_raw: start,
  end_date_raw: end,
  formatted_range: range,
})

const jobTitles = () =>
  screen
    .getAllByRole('link')
    .map(link => link.textContent)
    .filter(text => text?.endsWith('Job'))

describe('ResumePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useResumeItemPages.mockReturnValue(resumePages({ pages: [[]] }))
    useSkills.mockReturnValue(queryResult<SkillItem[]>({ data: [] }))
  })

  it('sets the document title', () => {
    render(<ResumePage />)
    expect(document.title).toBe('Resume | Rae Dev Portfolio')
  })

  it('shows a Home › Resume breadcrumb, with the current page unlinked', () => {
    render(<ResumePage />)

    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(trail).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(within(trail).queryByRole('link', { name: 'Resume' })).not.toBeInTheDocument()
    expect(within(trail).getByText('Resume')).toHaveAttribute('aria-current', 'page')
  })

  it('requests the paged resume and up to 100 published skills', () => {
    render(<ResumePage />)

    expect(useResumeItemPages).toHaveBeenCalled()
    expect(useSkills).toHaveBeenCalledWith({ status: 'publish', per_page: 100 })
  })

  it('shows loading indicators for both sections', () => {
    useResumeItemPages.mockReturnValue(resumePages({ isLoading: true }))
    useSkills.mockReturnValue(queryResult({ isLoading: true }))

    render(<ResumePage />)

    expect(screen.getByText('Loading resume data...')).toBeInTheDocument()
    expect(screen.getByText('Loading skills data...')).toBeInTheDocument()
    // No fallback content flashes up while the real data is on its way.
    expect(screen.queryByText('AI Platform Engineer')).not.toBeInTheDocument()
    expect(screen.queryByText('Cloud & DevOps')).not.toBeInTheDocument()
  })

  it('holds the experience list back until the skills have arrived, so entries do not grow afterwards', () => {
    useResumeItemPages.mockReturnValue(
      resumePages({ pages: [[makeResume({ id: 7, title: { rendered: 'Cloud Engineer' } })]] })
    )
    useSkills.mockReturnValue(queryResult({ isLoading: true }))

    const { rerender } = render(<ResumePage />)

    expect(screen.getByText('Loading resume data...')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Cloud Engineer' })).not.toBeInTheDocument()

    useSkills.mockReturnValue(queryResult<SkillItem[]>({ data: [makeSkill()] }))
    rerender(<ResumePage />)

    expect(screen.queryByText('Loading resume data...')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Cloud Engineer' })).toBeInTheDocument()
  })

  it('still lists the experience when the skills request fails', () => {
    useResumeItemPages.mockReturnValue(
      resumePages({ pages: [[makeResume({ id: 7, title: { rendered: 'Cloud Engineer' } })]] })
    )
    useSkills.mockReturnValue(queryResult({ error: new Error('down') }))

    render(<ResumePage />)

    expect(screen.getByRole('link', { name: 'Cloud Engineer' })).toBeInTheDocument()
  })

  it('reserves a screen of height while the experience loads, keeping the Skills card off screen', () => {
    useResumeItemPages.mockReturnValue(resumePages({ isLoading: true }))

    render(<ResumePage />)

    expect(screen.getByText('Loading resume data...').closest('[role="status"]')).toHaveClass(
      'min-h-screen'
    )
  })

  it('lists each resume item with a link to its detail page and its date range', () => {
    useResumeItemPages.mockReturnValue(
      resumePages({
        pages: [
          [
            makeResume({
              id: 7,
              title: { rendered: 'Cloud Engineer' },
              employment_dates: employment('2022-01-01', null, 'Jan 2022 - Present'),
            }),
          ],
        ],
      })
    )

    render(<ResumePage />)

    expect(screen.getByRole('link', { name: 'Cloud Engineer' })).toHaveAttribute(
      'href',
      '/resume/resume-7'
    )
    expect(screen.getByText('Jan 2022 - Present')).toBeInTheDocument()
  })

  it('shows the entries in the order the API sent them, page after page', () => {
    useResumeItemPages.mockReturnValue(
      resumePages({
        pages: [
          [
            makeResume({ id: 2, title: { rendered: 'Current Job' } }),
            makeResume({ id: 3, title: { rendered: 'Previous Job' } }),
          ],
          [makeResume({ id: 1, title: { rendered: 'Oldest Job' } })],
        ],
      })
    )

    render(<ResumePage />)

    expect(jobTitles()).toEqual(['Current Job', 'Previous Job', 'Oldest Job'])
  })

  it('tells the visitor when WordPress has no resume items', () => {
    render(<ResumePage />)

    expect(screen.getByText(/no resume items found/i)).toBeInTheDocument()
  })

  it('shows the error and static fallback experience when the resume request fails', () => {
    useResumeItemPages.mockReturnValue(resumePages({ error: new Error('HTTP 502: Bad Gateway') }))

    render(<ResumePage />)

    expect(screen.getByText('Error loading resume data: HTTP 502: Bad Gateway')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'AI Platform Engineer' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Audio Engineer' })).toBeInTheDocument()
  })

  describe('loading earlier roles', () => {
    const firstPage = [makeResume({ id: 2, title: { rendered: 'Current Job' } })]

    it('offers no button when every entry is loaded', () => {
      useResumeItemPages.mockReturnValue(resumePages({ pages: [firstPage] }))

      render(<ResumePage />)

      expect(screen.queryByRole('button', { name: /earlier roles/i })).not.toBeInTheDocument()
    })

    it('loads the next entries from the button', () => {
      useResumeItemPages.mockReturnValue(resumePages({ pages: [firstPage], hasNextPage: true }))

      render(<ResumePage />)
      fireEvent.click(screen.getByRole('button', { name: 'Load earlier roles' }))

      expect(fetchNextPage).toHaveBeenCalledTimes(1)
    })

    it('does not ask again while the next entries are on their way', () => {
      useResumeItemPages.mockReturnValue(
        resumePages({ pages: [firstPage], hasNextPage: true, isFetchingNextPage: true })
      )

      render(<ResumePage />)

      expect(screen.getByRole('button', { name: 'Loading earlier roles...' })).toBeDisabled()
    })

    it('keeps the entries and offers a retry when a later page fails', () => {
      useResumeItemPages.mockReturnValue(
        resumePages({ pages: [firstPage], hasNextPage: true, error: new Error('HTTP 502') })
      )

      render(<ResumePage />)

      expect(screen.getByRole('link', { name: 'Current Job' })).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent('Earlier roles could not be loaded.')
      // Not the whole-page failure: no error banner, no static fallback.
      expect(screen.queryByText(/error loading resume data/i)).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Audio Engineer' })).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      expect(fetchNextPage).toHaveBeenCalledTimes(1)
    })

    describe('on scroll', () => {
      let observed: { callback: IntersectionObserverCallback; options?: IntersectionObserverInit }[]

      beforeEach(() => {
        observed = []
        vi.stubGlobal(
          'IntersectionObserver',
          class {
            constructor(
              callback: IntersectionObserverCallback,
              options?: IntersectionObserverInit
            ) {
              observed.push({ callback, options })
            }
            observe() {}
            disconnect() {}
          }
        )
      })

      afterEach(() => {
        vi.unstubAllGlobals()
      })

      const scrollToEnd = () =>
        observed[observed.length - 1].callback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          {} as IntersectionObserver
        )

      it('loads the next entries as the end of the list comes near', () => {
        useResumeItemPages.mockReturnValue(resumePages({ pages: [firstPage], hasNextPage: true }))

        render(<ResumePage />)
        expect(observed[0].options?.rootMargin).toBe('0px 0px 800px 0px')
        scrollToEnd()

        expect(fetchNextPage).toHaveBeenCalledTimes(1)
      })

      it('watches nothing once every entry is loaded', () => {
        useResumeItemPages.mockReturnValue(resumePages({ pages: [firstPage] }))

        render(<ResumePage />)

        expect(observed).toHaveLength(0)
      })
    })
  })

  it('groups skills under their category headings', () => {
    useSkills.mockReturnValue(
      queryResult({
        data: [
          makeSkill({ id: 1, skills_type: 'Languages & Frameworks', skills_value: 'TypeScript' }),
          makeSkill({ id: 2, skills_type: 'Cloud & DevOps', skills_value: 'AWS' }),
        ],
      })
    )

    render(<ResumePage />)

    expect(screen.getByText('Languages & Frameworks')).toBeInTheDocument()
    expect(screen.getByText('Cloud & DevOps')).toBeInTheDocument()
    expect(screen.getByText('TypeScript')).toBeInTheDocument()
    expect(screen.getByText('AWS')).toBeInTheDocument()
    expect(screen.queryByText(/no skills found/i)).not.toBeInTheDocument()
    // Real skills replace the static fallback badges.
    expect(screen.queryByText('IaC')).not.toBeInTheDocument()
  })

  it('shows a warning and static fallback skills when the skills request fails', () => {
    useSkills.mockReturnValue(queryResult({ error: new Error('nope') }))

    render(<ResumePage />)

    expect(screen.getByText(/skills data unavailable/i)).toBeInTheDocument()
    expect(screen.getByText('Docker')).toBeInTheDocument()
    expect(screen.queryByText(/no skills found/i)).not.toBeInTheDocument()
  })

  it('shows an empty message when WordPress has no skills', () => {
    render(<ResumePage />)

    expect(screen.getByText(/no skills found/i)).toBeInTheDocument()
  })

  it('still shows resume items when only the skills request fails', () => {
    useResumeItemPages.mockReturnValue(
      resumePages({ pages: [[makeResume({ title: { rendered: 'Senior Engineer' } })]] })
    )
    useSkills.mockReturnValue(queryResult({ error: new Error('nope') }))

    render(<ResumePage />)

    expect(screen.getByRole('link', { name: 'Senior Engineer' })).toBeInTheDocument()
  })
})
