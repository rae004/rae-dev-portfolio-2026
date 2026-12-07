import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { makeResume, makeSkill, queryResult } from '../test/fixtures'
import type { ResumeItem, SkillItem } from '../types/wordpress'

vi.mock('@tanstack/react-router', () => import('../test/routerMock'))

const useResumeItems = vi.fn()
const useSkills = vi.fn()
vi.mock('../hooks/useWordPress', () => ({
  useResumeItems: (...args: unknown[]) => useResumeItems(...args),
  useSkills: (...args: unknown[]) => useSkills(...args),
}))

import ResumePage from './ResumePage'

// WordPress reports a current role with end_date "Present" and no raw end date.
const employment = (start: string, end: string | null, range: string) => ({
  start_date: start,
  end_date: end ?? 'Present',
  currently_employed: end === null,
  start_date_raw: start,
  end_date_raw: end,
  formatted_range: range,
})

describe('ResumePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useResumeItems.mockReturnValue(queryResult<ResumeItem[]>({ data: [] }))
    useSkills.mockReturnValue(queryResult<SkillItem[]>({ data: [] }))
  })

  it('sets the document title', () => {
    render(<ResumePage />)
    expect(document.title).toBe('Resume | Rae Dev Portfolio')
  })

  it('requests published resume items and up to 100 published skills', () => {
    render(<ResumePage />)

    expect(useResumeItems).toHaveBeenCalledWith(expect.objectContaining({ status: 'publish' }))
    expect(useSkills).toHaveBeenCalledWith({ status: 'publish', per_page: 100 })
  })

  it('shows loading indicators for both sections', () => {
    useResumeItems.mockReturnValue(queryResult({ isLoading: true }))
    useSkills.mockReturnValue(queryResult({ isLoading: true }))

    render(<ResumePage />)

    expect(screen.getByText('Loading resume data...')).toBeInTheDocument()
    expect(screen.getByText('Loading skills data...')).toBeInTheDocument()
    // No fallback content flashes up while the real data is on its way.
    expect(screen.queryByText('AI Platform Engineer')).not.toBeInTheDocument()
    expect(screen.queryByText('Cloud & DevOps')).not.toBeInTheDocument()
  })

  it('holds the experience list back until the skills have arrived, so entries do not grow afterwards', () => {
    useResumeItems.mockReturnValue(
      queryResult({ data: [makeResume({ id: 7, title: { rendered: 'Cloud Engineer' } })] })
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
    useResumeItems.mockReturnValue(
      queryResult({ data: [makeResume({ id: 7, title: { rendered: 'Cloud Engineer' } })] })
    )
    useSkills.mockReturnValue(queryResult({ error: new Error('down') }))

    render(<ResumePage />)

    expect(screen.getByRole('link', { name: 'Cloud Engineer' })).toBeInTheDocument()
  })

  it('reserves a screen of height while the experience loads, keeping the Skills card off screen', () => {
    useResumeItems.mockReturnValue(queryResult({ isLoading: true }))

    render(<ResumePage />)

    expect(screen.getByText('Loading resume data...').closest('[role="status"]')).toHaveClass(
      'min-h-screen'
    )
  })

  it('lists each resume item with a link to its detail page and its date range', () => {
    useResumeItems.mockReturnValue(
      queryResult({
        data: [
          makeResume({
            id: 7,
            title: { rendered: 'Cloud Engineer' },
            employment_dates: employment('2022-01-01', null, 'Jan 2022 - Present'),
          }),
        ],
      })
    )

    render(<ResumePage />)

    expect(screen.getByRole('link', { name: 'Cloud Engineer' })).toHaveAttribute(
      'href',
      '/resume/7'
    )
    expect(screen.getByText('Jan 2022 - Present')).toBeInTheDocument()
  })

  it('orders resume items with the current job first, then most recent', () => {
    useResumeItems.mockReturnValue(
      queryResult({
        data: [
          makeResume({
            id: 1,
            title: { rendered: 'Oldest Job' },
            employment_dates: employment('2010-01-01', '2012-01-01', '2010 - 2012'),
          }),
          makeResume({
            id: 2,
            title: { rendered: 'Current Job' },
            employment_dates: employment('2022-01-01', null, '2022 - Present'),
          }),
          makeResume({
            id: 3,
            title: { rendered: 'Previous Job' },
            employment_dates: employment('2015-01-01', '2021-12-01', '2015 - 2021'),
          }),
        ],
      })
    )

    render(<ResumePage />)

    const titles = screen
      .getAllByRole('link')
      .map(link => link.textContent)
      .filter(text => text?.endsWith('Job'))
    expect(titles).toEqual(['Current Job', 'Previous Job', 'Oldest Job'])
  })

  it('tells the visitor when WordPress has no resume items', () => {
    render(<ResumePage />)

    expect(screen.getByText(/no resume items found/i)).toBeInTheDocument()
  })

  it('shows the error and static fallback experience when the resume request fails', () => {
    useResumeItems.mockReturnValue(queryResult({ error: new Error('HTTP 502: Bad Gateway') }))

    render(<ResumePage />)

    expect(screen.getByText('Error loading resume data: HTTP 502: Bad Gateway')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'AI Platform Engineer' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Audio Engineer' })).toBeInTheDocument()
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
    useResumeItems.mockReturnValue(
      queryResult({ data: [makeResume({ title: { rendered: 'Senior Engineer' } })] })
    )
    useSkills.mockReturnValue(queryResult({ error: new Error('nope') }))

    render(<ResumePage />)

    expect(screen.getByRole('link', { name: 'Senior Engineer' })).toBeInTheDocument()
  })
})
