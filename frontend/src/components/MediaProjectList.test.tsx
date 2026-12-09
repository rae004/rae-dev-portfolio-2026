import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { makeMediaProject } from '../test/fixtures'
import type { MediaProject } from '../types/wordpress'
import MediaProjectList from './MediaProjectList'

// The card has its own tests; a stub keeps these focused on the list.
vi.mock('./MediaProjectCard', () => ({
  default: ({ project }: { project: MediaProject }) => (
    <div data-testid='media-card'>{project.title.rendered}</div>
  ),
}))

const projects = [
  makeMediaProject({ id: 1, title: { rendered: 'First' }, project_type: 'Music' }),
  makeMediaProject({ id: 2, title: { rendered: 'Second' }, project_type: 'Audio_Post_Production' }),
]

describe('MediaProjectList', () => {
  it('shows every project it is given, in order, with no tabs', () => {
    render(<MediaProjectList projects={projects} totalCount={2} onClearFilters={vi.fn()} />)

    expect(screen.getAllByTestId('media-card').map(card => card.textContent)).toEqual([
      'First',
      'Second',
    ])
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
  })

  it('announces how many projects are showing out of the total', () => {
    render(<MediaProjectList projects={[projects[0]]} totalCount={31} onClearFilters={vi.fn()} />)

    expect(screen.getByRole('status')).toHaveTextContent('Showing 1 of 31 projects')
  })

  it('uses the singular when there is one project in total', () => {
    render(<MediaProjectList projects={[projects[0]]} totalCount={1} onClearFilters={vi.fn()} />)

    expect(screen.getByRole('status')).toHaveTextContent('Showing 1 of 1 project')
  })

  it('explains an empty result and offers to clear the filters', () => {
    const onClearFilters = vi.fn()
    render(<MediaProjectList projects={[]} totalCount={31} onClearFilters={onClearFilters} />)

    expect(screen.getByRole('status')).toHaveTextContent('Showing 0 of 31 projects')
    expect(screen.getByText('No projects match these filters.')).toBeInTheDocument()
    expect(screen.queryByTestId('media-card')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(onClearFilters).toHaveBeenCalledTimes(1)
  })
})
