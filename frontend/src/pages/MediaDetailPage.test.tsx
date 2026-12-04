import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { makeMediaProject, makeSkill, queryResult } from '../test/fixtures'
import { useParams } from '../test/routerMock'
import type { MediaProject } from '../types/wordpress'

vi.mock('@tanstack/react-router', () => import('../test/routerMock'))

const useMediaProject = vi.fn()
const useMediaProjectsWithSeparation = vi.fn()
const useSkills = vi.fn()
vi.mock('../hooks/useWordPress', () => ({
  useMediaProject: (...args: unknown[]) => useMediaProject(...args),
  useMediaProjectsWithSeparation: (...args: unknown[]) => useMediaProjectsWithSeparation(...args),
  useSkills: (...args: unknown[]) => useSkills(...args),
}))

import MediaDetailPage from './MediaDetailPage'

const album = makeMediaProject({
  id: 2,
  title: { rendered: 'Middle Album' },
  date: '2022-06-15T00:00:00',
  project_type: 'Music',
  music_artist_name: 'Zed',
})
const newerAlbum = makeMediaProject({
  id: 3,
  title: { rendered: 'Newer Album' },
  date: '2024-06-15T00:00:00',
  project_type: 'Music',
})
const olderFilm = makeMediaProject({
  id: 1,
  title: { rendered: 'Older Film' },
  date: '2020-06-15T00:00:00',
  project_type: 'Audio_Post_Production',
  audio_director: 'Kubrick',
})

const allProjects = (all: MediaProject[]) => queryResult({ data: { all } })

describe('MediaDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useParams.mockReturnValue({ mediaId: '2' })
    useMediaProject.mockReturnValue(queryResult({ data: album }))
    // Deliberately out of order: the page must sort before picking neighbours.
    useMediaProjectsWithSeparation.mockReturnValue(allProjects([olderFilm, newerAlbum, album]))
    useSkills.mockReturnValue(queryResult({ data: [] }))
  })

  it('titles the document with the project once loaded', () => {
    render(<MediaDetailPage />)
    expect(document.title).toBe('Middle Album | Rae Dev Portfolio')
  })

  it('loads the media project named by the route param', () => {
    render(<MediaDetailPage />)

    expect(useMediaProject).toHaveBeenCalledWith(2)
  })

  it('shows a loading message while the project loads', () => {
    useMediaProject.mockReturnValue(queryResult({ isLoading: true }))

    render(<MediaDetailPage />)

    expect(screen.getByText('Loading project details...')).toBeInTheDocument()
  })

  it.each([
    ['the request fails', queryResult({ error: new Error('404') })],
    ['the project does not exist', queryResult({ data: undefined })],
  ])('shows a not-found message with a way back when %s', (_case, result) => {
    useMediaProject.mockReturnValue(result)

    render(<MediaDetailPage />)

    expect(screen.getByText(/media project not found or could not be loaded/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Media Projects' })).toHaveAttribute(
      'href',
      '/media'
    )
  })

  it('renders a music project with its title, type, date and description', () => {
    useMediaProject.mockReturnValue(
      queryResult({
        data: {
          ...album,
          title: { rendered: 'Rock &amp; Roll' },
          content: { rendered: '<p>Recorded <em>live</em> to tape</p>', protected: false },
        },
      })
    )

    render(<MediaDetailPage />)

    expect(screen.getByRole('heading', { level: 1, name: 'Rock & Roll' })).toBeInTheDocument()
    expect(screen.getAllByText('Music Project').length).toBeGreaterThan(0)
    expect(screen.getByText('June 2022')).toBeInTheDocument()
    expect(screen.getByText('live').tagName).toBe('EM')
    expect(screen.getByRole('link', { name: /more music projects/i })).toHaveAttribute(
      'href',
      '/media'
    )
    expect(screen.queryByRole('link', { name: /more audio post/i })).not.toBeInTheDocument()
  })

  it('renders an audio post project with its own label and follow-up link', () => {
    useParams.mockReturnValue({ mediaId: '1' })
    useMediaProject.mockReturnValue(queryResult({ data: olderFilm }))

    render(<MediaDetailPage />)

    expect(screen.getAllByText('Audio Post Production').length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: /more audio post projects/i })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /more music projects/i })).not.toBeInTheDocument()
    expect(screen.getByText('Kubrick')).toBeInTheDocument()
  })

  it('shows the featured image with descriptive alt text when there is one', () => {
    useMediaProject.mockReturnValue(
      queryResult({ data: { ...album, featured_image_url: 'https://cdn.test/cover.jpg' } })
    )

    render(<MediaDetailPage />)

    expect(screen.getByRole('img', { name: 'Middle Album artwork' })).toHaveAttribute(
      'src',
      'https://cdn.test/cover.jpg'
    )
  })

  it('renders no artwork when the project has no featured image', () => {
    render(<MediaDetailPage />)

    expect(screen.queryByRole('img', { name: /artwork/i })).not.toBeInTheDocument()
  })

  it('shows related skills grouped by category', () => {
    useMediaProject.mockReturnValue(
      queryResult({
        data: {
          ...album,
          related_skills: [makeSkill({ id: 5, skills_type: 'Audio', skills_value: 'Pro Tools' })],
        },
      })
    )

    render(<MediaDetailPage />)

    expect(screen.getByRole('heading', { name: 'Related Skills' })).toBeInTheDocument()
    expect(screen.getByText('Pro Tools')).toBeInTheDocument()
  })

  it('hides the Related Skills section when there are none', () => {
    render(<MediaDetailPage />)

    expect(screen.queryByRole('heading', { name: 'Related Skills' })).not.toBeInTheDocument()
  })

  it('suggests other projects of the same type only', () => {
    render(<MediaDetailPage />)

    const related = screen.getByRole('heading', { name: 'Related Projects' }).closest('.card-body')
    expect(related).toHaveTextContent('Newer Album')
    expect(screen.getByRole('heading', { level: 3, name: 'Newer Album' })).toBeInTheDocument()
    expect(related).not.toHaveTextContent('Older Film')
    expect(related).not.toHaveTextContent('Middle Album')
  })

  it('caps related projects at three', () => {
    const others = [10, 11, 12, 13].map(id =>
      makeMediaProject({ id, title: { rendered: `Album ${id}` }, project_type: 'Music' })
    )
    useMediaProjectsWithSeparation.mockReturnValue(allProjects([album, ...others]))

    render(<MediaDetailPage />)

    const related = screen.getByRole('heading', { name: 'Related Projects' }).closest('.card-body')
    expect(related?.querySelectorAll('a')).toHaveLength(3)
  })

  it('says so when no other project shares the type', () => {
    useMediaProjectsWithSeparation.mockReturnValue(allProjects([album, olderFilm]))

    render(<MediaDetailPage />)

    expect(screen.getByText('No other projects of this type found.')).toBeInTheDocument()
  })

  it('links to the neighbouring projects in newest-first order', () => {
    render(<MediaDetailPage />)

    expect(screen.getByRole('link', { name: /previous.*newer album/i })).toHaveAttribute(
      'href',
      '/media/3'
    )
    expect(screen.getByRole('link', { name: /next.*older film/i })).toHaveAttribute(
      'href',
      '/media/1'
    )
  })

  it('still renders the project while the list used for navigation is loading', () => {
    useMediaProjectsWithSeparation.mockReturnValue(queryResult({ isLoading: true }))

    render(<MediaDetailPage />)

    expect(screen.getByRole('heading', { level: 1, name: 'Middle Album' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Related Projects' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /previous:/i })).not.toBeInTheDocument()
  })

  it('shows the release date, not the publish date, in the header and related projects', () => {
    const released = {
      ...album,
      date: '2026-09-27 23:44:10',
      music_release_date: '2006-10-24',
    } as MediaProject
    const sibling = makeMediaProject({
      id: 9,
      title: { rendered: 'Sibling' },
      date: '2026-09-27 23:44:10',
      project_type: 'Music',
      music_release_date: '2011-03-24',
    } as Partial<MediaProject>)
    useMediaProject.mockReturnValue(queryResult({ data: released }))
    useMediaProjectsWithSeparation.mockReturnValue(allProjects([released, sibling]))

    render(<MediaDetailPage />)

    expect(screen.getByText('October 2006')).toBeInTheDocument()
    expect(screen.getByText('Mar 2011')).toBeInTheDocument()
    expect(screen.queryByText(/2026/)).not.toBeInTheDocument()
  })

  it('orders Previous / Next like the /media list: by release date, newest first', () => {
    const music = (id: number, title: string, release: string) =>
      makeMediaProject({
        id,
        title: { rendered: title },
        date: '2026-09-27 23:44:10', // all published the same day
        project_type: 'Music',
        music_release_date: release,
      } as Partial<MediaProject>)
    const a = music(1, 'Oldest', '2006-10-24')
    const b = music(2, 'Middle', '2011-03-24')
    const c = music(3, 'Newest', '2014-06-01')
    useParams.mockReturnValue({ mediaId: '2' })
    useMediaProject.mockReturnValue(queryResult({ data: b }))
    useMediaProjectsWithSeparation.mockReturnValue(allProjects([a, c, b]))

    render(<MediaDetailPage />)

    expect(screen.getByRole('link', { name: /previous.*newest/i })).toHaveAttribute(
      'href',
      '/media/3'
    )
    expect(screen.getByRole('link', { name: /next.*oldest/i })).toHaveAttribute('href', '/media/1')
  })

  it('has no Share Project button', () => {
    render(<MediaDetailPage />)

    expect(screen.queryByRole('button', { name: /share project/i })).not.toBeInTheDocument()
  })
})
