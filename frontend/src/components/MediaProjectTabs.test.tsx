import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import type { MediaProject, MusicProject, AudioPostProject } from '../types/wordpress'

// The card has its own tests; a stub keeps these focused on tab behaviour.
vi.mock('./MediaProjectCard', () => ({
  default: ({ project }: { project: MediaProject }) => (
    <div data-testid='media-card'>{project.title.rendered}</div>
  ),
}))

import MediaProjectTabs from './MediaProjectTabs'

const makeMedia = (id: number, title: string, project_type: MediaProject['project_type']) =>
  ({ id, title: { rendered: title }, project_type, related_skills: [] }) as unknown as MediaProject

const music = [
  makeMedia(1, 'Album One', 'Music'),
  makeMedia(2, 'Album Two', 'Music'),
] as MusicProject[]
const audioPost = [makeMedia(3, 'Short Film', 'Audio_Post_Production')] as AudioPostProject[]
const uncategorized = [makeMedia(4, 'Mystery Tape', null)]

type TabsProps = ComponentProps<typeof MediaProjectTabs>

const renderTabs = (props: Partial<TabsProps> = {}) => {
  const onTabChange = vi.fn()
  render(
    <MediaProjectTabs
      musicProjects={music}
      audioPostProjects={audioPost}
      uncategorizedProjects={[]}
      activeTab='all'
      onTabChange={onTabChange}
      {...props}
    />
  )
  return { onTabChange }
}

const cardTitles = () => screen.getAllByTestId('media-card').map(card => card.textContent)

describe('MediaProjectTabs', () => {
  it('shows a count on each tab, with All including uncategorized projects', () => {
    renderTabs({ uncategorizedProjects: uncategorized })

    expect(
      within(screen.getByRole('button', { name: /all projects/i })).getByText('4')
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole('button', { name: /music projects/i })).getByText('2')
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole('button', { name: /audio post production/i })).getByText('1')
    ).toBeInTheDocument()
  })

  it('marks only the active tab as active', () => {
    renderTabs({ activeTab: 'music' })

    expect(screen.getByRole('button', { name: /music projects/i })).toHaveClass('tab-active')
    expect(screen.getByRole('button', { name: /all projects/i })).not.toHaveClass('tab-active')
    expect(screen.getByRole('button', { name: /audio post production/i })).not.toHaveClass(
      'tab-active'
    )
  })

  it.each([
    [/all projects/i, 'all'],
    [/music projects/i, 'music'],
    [/audio post production/i, 'audioPost'],
  ] as const)('clicking %s asks the parent to switch to the %s tab', (name, tab) => {
    const { onTabChange } = renderTabs({ activeTab: 'music' })

    fireEvent.click(screen.getByRole('button', { name }))

    expect(onTabChange).toHaveBeenCalledWith(tab)
  })

  it('lists music then audio post projects on the All tab', () => {
    renderTabs()

    expect(cardTitles()).toEqual(['Album One', 'Album Two', 'Short Film'])
  })

  it('lists only music projects on the Music tab', () => {
    renderTabs({ activeTab: 'music' })

    expect(cardTitles()).toEqual(['Album One', 'Album Two'])
    expect(screen.getByRole('heading', { name: 'Music Projects (2)' })).toBeInTheDocument()
  })

  it('lists only audio post projects on the Audio Post tab', () => {
    renderTabs({ activeTab: 'audioPost' })

    expect(cardTitles()).toEqual(['Short Film'])
    expect(screen.getByRole('heading', { name: 'Audio Post Production (1)' })).toBeInTheDocument()
  })

  it.each([
    ['all', /no projects found\. create some media projects/i],
    ['music', /no music projects found/i],
    ['audioPost', /no audio post production projects found/i],
  ] as const)('shows a tab-specific empty message on the %s tab', (activeTab, message) => {
    renderTabs({ activeTab, musicProjects: [], audioPostProjects: [] })

    expect(screen.getByText(message)).toBeInTheDocument()
    expect(screen.queryByTestId('media-card')).not.toBeInTheDocument()
  })

  it('shows a loading indicator instead of cards or an empty message while loading', () => {
    renderTabs({ isLoading: true, musicProjects: [], audioPostProjects: [] })

    expect(screen.getByText('Loading projects...')).toBeInTheDocument()
    expect(screen.queryByText(/no projects found/i)).not.toBeInTheDocument()
  })

  it('shows uncategorized projects in their own section on a filtered tab', () => {
    renderTabs({ activeTab: 'music', uncategorizedProjects: uncategorized })

    expect(screen.getByText('Uncategorized Projects')).toBeInTheDocument()
    expect(cardTitles()).toEqual(['Album One', 'Album Two', 'Mystery Tape'])
  })

  it('shows each uncategorized project once on the All tab', () => {
    renderTabs({ uncategorizedProjects: uncategorized })

    expect(cardTitles()).toEqual(['Album One', 'Album Two', 'Short Film', 'Mystery Tape'])
    expect(screen.queryByText('Uncategorized Projects')).not.toBeInTheDocument()
  })

  it('shows uncategorized projects on the All tab even when nothing else matches', () => {
    renderTabs({ musicProjects: [], audioPostProjects: [], uncategorizedProjects: uncategorized })

    expect(cardTitles()).toEqual(['Mystery Tape'])
    expect(screen.queryByText(/no projects found/i)).not.toBeInTheDocument()
  })

  it('omits the uncategorized section when there are none', () => {
    renderTabs()

    expect(screen.queryByText('Uncategorized Projects')).not.toBeInTheDocument()
  })
})
