import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { makeSoftwareProject, queryResult } from '../test/fixtures'

vi.mock('@tanstack/react-router', () => import('../test/routerMock'))

const useSoftwareProjects = vi.fn()
vi.mock('../hooks/useWordPress', () => ({
  useSoftwareProjects: (...args: unknown[]) => useSoftwareProjects(...args),
}))

import ProjectsPage from './ProjectsPage'

describe('ProjectsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows a Home › Projects breadcrumb, with the current page unlinked', () => {
    useSoftwareProjects.mockReturnValue(queryResult({ isLoading: true }))

    render(<ProjectsPage />)

    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(trail).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(within(trail).queryByRole('link', { name: 'Projects' })).not.toBeInTheDocument()
    expect(within(trail).getByText('Projects')).toHaveAttribute('aria-current', 'page')
  })

  it('shows a loading indicator while projects load', () => {
    useSoftwareProjects.mockReturnValue(queryResult({ isLoading: true }))

    render(<ProjectsPage />)

    expect(screen.getByText('Loading projects...')).toBeInTheDocument()
    expect(screen.queryByText(/no projects yet/i)).not.toBeInTheDocument()
  })

  it('shows the API error message when the request fails', () => {
    useSoftwareProjects.mockReturnValue(queryResult({ error: new Error('HTTP 500') }))

    render(<ProjectsPage />)

    expect(screen.getByText(/unable to load projects from wordpress cms\. HTTP 500/i)).toBeVisible()
    expect(screen.queryByText(/no projects yet/i)).not.toBeInTheDocument()
  })

  it('shows an empty state when there are no projects', () => {
    useSoftwareProjects.mockReturnValue(queryResult({ data: [] }))

    render(<ProjectsPage />)

    expect(screen.getByRole('heading', { name: 'No projects yet' })).toBeInTheDocument()
  })

  it('pluralizes the project count', () => {
    useSoftwareProjects.mockReturnValue(
      queryResult({
        data: [
          makeSoftwareProject({ id: 1, title: { rendered: 'One' } }),
          makeSoftwareProject({ id: 2, title: { rendered: 'Two' } }),
        ],
      })
    )

    render(<ProjectsPage />)

    expect(screen.getByText('Showing 2 projects')).toBeInTheDocument()
  })

  it('uses the singular for a single project', () => {
    useSoftwareProjects.mockReturnValue(queryResult({ data: [makeSoftwareProject()] }))

    render(<ProjectsPage />)

    expect(screen.getByText('Showing 1 project')).toBeInTheDocument()
  })

  it('orders cards by release date, newest first, regardless of API order', () => {
    useSoftwareProjects.mockReturnValue(
      queryResult({
        data: [
          makeSoftwareProject({
            id: 1,
            title: { rendered: 'Oldest' },
            project_release_date: '2019-05-01',
          }),
          makeSoftwareProject({
            id: 2,
            title: { rendered: 'Newest' },
            project_release_date: '2025-02-01',
          }),
          makeSoftwareProject({
            id: 3,
            title: { rendered: 'Middle' },
            project_release_date: '2022-08-01',
          }),
        ],
      })
    )

    render(<ProjectsPage />)

    const titles = screen.getAllByRole('heading', { level: 2 }).map(h => h.textContent)
    expect(titles).toEqual(['Newest', 'Middle', 'Oldest'])
    expect(screen.getByRole('link', { name: 'Newest' })).toHaveAttribute(
      'href',
      '/projects/software-2'
    )
  })
})
