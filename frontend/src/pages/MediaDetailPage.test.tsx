import { describe, it, expect, beforeEach, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { makeMediaProject, makeSkill, queryResult } from '../test/fixtures'
import { navigate, useParams } from '../test/routerMock'
import type { MediaProject } from '../types/wordpress'

vi.mock('@tanstack/react-router', () => import('../test/routerMock'))

const useMediaProject = vi.fn()
const useMediaProjects = vi.fn()
const useSkills = vi.fn()
vi.mock('../hooks/useWordPress', () => ({
  useMediaProject: (...args: unknown[]) => useMediaProject(...args),
  useMediaProjects: (...args: unknown[]) => useMediaProjects(...args),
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

const allProjects = (all: MediaProject[]) => queryResult({ data: all })

describe('MediaDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useParams.mockReturnValue({ slug: 'media-2' })
    useMediaProject.mockReturnValue(queryResult({ data: album }))
    // Deliberately out of order: the page must sort before picking neighbours.
    useMediaProjects.mockReturnValue(allProjects([olderFilm, newerAlbum, album]))
    useSkills.mockReturnValue(queryResult({ data: [] }))
  })

  it('replaces an old numeric-ID URL with the slug URL, and leaves a slug URL alone', () => {
    useParams.mockReturnValue({ slug: '2' })
    render(<MediaDetailPage />)
    expect(useMediaProject).toHaveBeenCalledWith('2')
    expect(navigate).toHaveBeenCalledWith({
      to: '/media/$slug',
      params: { slug: 'media-2' },
      replace: true,
    })

    cleanup()
    navigate.mockClear()
    useParams.mockReturnValue({ slug: 'media-2' })
    render(<MediaDetailPage />)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('titles the document with the project once loaded', () => {
    render(<MediaDetailPage />)
    expect(document.title).toBe('Middle Album | Rae Dev Portfolio')
  })

  it('loads the media project named by the route param', () => {
    render(<MediaDetailPage />)

    expect(useMediaProject).toHaveBeenCalledWith('media-2')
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
    expect(screen.getByRole('link', { name: 'Back to Media' })).toHaveAttribute('href', '/media')
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(trail).getByText('Not found')).toHaveAttribute('aria-current', 'page')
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
    // The list has no per-type view to link to.
    expect(screen.queryByRole('link', { name: /more music projects/i })).not.toBeInTheDocument()
  })

  it('renders an audio post project with its own label', () => {
    useParams.mockReturnValue({ slug: 'media-1' })
    useMediaProject.mockReturnValue(queryResult({ data: olderFilm }))

    render(<MediaDetailPage />)

    expect(screen.getAllByText('Audio Post Production').length).toBeGreaterThan(0)
    expect(screen.queryByRole('link', { name: /more audio post/i })).not.toBeInTheDocument()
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

  it('starts a fresh artwork element for the next item instead of reusing the previous one', () => {
    const withCover = (project: MediaProject, url: string) =>
      queryResult({ data: { ...project, featured_image_url: url } })
    useMediaProject.mockReturnValue(withCover(album, 'https://cdn.test/middle.jpg'))
    const { rerender } = render(<MediaDetailPage />)
    const previous = screen.getByRole('img', { name: 'Middle Album artwork' })

    useParams.mockReturnValue({ slug: 'media-3' })
    useMediaProject.mockReturnValue(withCover(newerAlbum, 'https://cdn.test/newer.jpg'))
    rerender(<MediaDetailPage />)

    const next = screen.getByRole('img', { name: 'Newer Album artwork' })
    expect(next).not.toBe(previous)
    expect(previous).not.toBeInTheDocument()
  })

  it("sets the artwork's size so the page holds its space before it loads", () => {
    useMediaProject.mockReturnValue(
      queryResult({
        data: {
          ...album,
          featured_image_url: 'https://cdn.test/cover.jpg',
          featured_image_width: 1600,
          featured_image_height: 900,
        },
      })
    )

    render(<MediaDetailPage />)

    const image = screen.getByRole('img', { name: 'Middle Album artwork' })
    expect(image).toHaveAttribute('width', '1600')
    expect(image).toHaveAttribute('height', '900')
  })

  it('sets no size on the artwork when the API does not know it', () => {
    useMediaProject.mockReturnValue(
      queryResult({
        data: {
          ...album,
          featured_image_url: 'https://cdn.test/cover.jpg',
          featured_image_width: null,
          featured_image_height: null,
        },
      })
    )

    render(<MediaDetailPage />)

    const image = screen.getByRole('img', { name: 'Middle Album artwork' })
    expect(image).not.toHaveAttribute('width')
    expect(image).not.toHaveAttribute('height')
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

  it('lists only the highlighted projects, whatever their type', () => {
    useMediaProjects.mockReturnValue(
      allProjects([{ ...olderFilm, highlighted: true }, newerAlbum, album])
    )

    render(<MediaDetailPage />)

    const highlighted = screen
      .getByRole('heading', { name: 'Highlighted Projects' })
      .closest('.card-body')
    expect(highlighted).toHaveTextContent('Older Film')
    expect(highlighted).not.toHaveTextContent('Newer Album')
  })

  it('leaves the project being viewed out of its own list', () => {
    useMediaProjects.mockReturnValue(
      allProjects([
        olderFilm,
        { ...newerAlbum, highlighted: true },
        { ...album, highlighted: true },
      ])
    )

    render(<MediaDetailPage />)

    const highlighted = screen
      .getByRole('heading', { name: 'Highlighted Projects' })
      .closest('.card-body')
    expect(highlighted).toHaveTextContent('Newer Album')
    expect(highlighted).not.toHaveTextContent('Middle Album')
  })

  it('puts Highlighted Projects in the main content area, two to a row with a lone last one centred', () => {
    useMediaProjects.mockReturnValue(
      allProjects(
        [10, 11, 12].map(id =>
          makeMediaProject({ id, title: { rendered: `Album ${id}` }, highlighted: true })
        )
      )
    )

    render(<MediaDetailPage />)

    const heading = screen.getByRole('heading', { name: 'Highlighted Projects' })
    expect(heading.closest('.lg\\:col-span-2')).not.toBeNull()
    expect(heading.closest('.lg\\:col-span-1')).toBeNull()

    const list = heading.closest('.card-body')?.querySelector('.flex-wrap')
    expect(list).toHaveClass('justify-center')
    expect(list?.children).toHaveLength(3)
    Array.from(list?.children ?? []).forEach(tile =>
      expect(tile).toHaveClass('sm:w-[calc(50%-0.5rem)]')
    )
  })

  it('shows each highlighted project with its thumbnail, falling back to the full image, and text alone without one', () => {
    useMediaProjects.mockReturnValue(
      allProjects([
        makeMediaProject({
          id: 10,
          title: { rendered: 'With Thumb' },
          highlighted: true,
          featured_image_thumbnail_url: 'https://media.test/thumb.jpg',
          featured_image_url: 'https://media.test/full.jpg',
        }),
        makeMediaProject({
          id: 11,
          title: { rendered: 'Full Only' },
          highlighted: true,
          featured_image_thumbnail_url: null,
          featured_image_url: 'https://media.test/full-only.jpg',
        }),
        makeMediaProject({ id: 12, title: { rendered: 'No Image' }, highlighted: true }),
        album,
      ])
    )

    render(<MediaDetailPage />)

    const tile = (title: string) =>
      screen.getByRole('heading', { level: 3, name: title }).closest('a') as HTMLElement
    expect(tile('With Thumb').querySelector('img')).toHaveAttribute(
      'src',
      'https://media.test/thumb.jpg'
    )
    expect(tile('Full Only').querySelector('img')).toHaveAttribute(
      'src',
      'https://media.test/full-only.jpg'
    )
    expect(tile('No Image').querySelector('img')).toBeNull()
    // Decorative: the title names the link, so the image adds nothing to read out.
    expect(tile('With Thumb').querySelector('img')).toHaveAttribute('alt', '')
    expect(screen.getByRole('link', { name: /With Thumb/ })).toHaveAttribute(
      'href',
      '/media/media-10'
    )
  })

  it('lists every highlighted project, in /media order, with no cap', () => {
    const others = [10, 11, 12, 13].map(id =>
      makeMediaProject({
        id,
        title: { rendered: `Album ${id}` },
        date: `20${id}-01-01T00:00:00`,
        project_type: 'Music',
        highlighted: true,
      })
    )
    useMediaProjects.mockReturnValue(allProjects([album, ...others]))

    render(<MediaDetailPage />)

    const titles = screen.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)
    expect(titles).toEqual(['Album 13', 'Album 12', 'Album 11', 'Album 10'])
  })

  it('hides the Highlighted Projects section when none are highlighted', () => {
    render(<MediaDetailPage />)

    expect(screen.queryByRole('heading', { name: 'Highlighted Projects' })).not.toBeInTheDocument()
  })

  it('hides the section when the only highlighted project is the one being viewed', () => {
    useMediaProject.mockReturnValue(queryResult({ data: { ...album, highlighted: true } }))
    useMediaProjects.mockReturnValue(
      allProjects([olderFilm, newerAlbum, { ...album, highlighted: true }])
    )

    render(<MediaDetailPage />)

    expect(screen.queryByRole('heading', { name: 'Highlighted Projects' })).not.toBeInTheDocument()
  })

  it('links to the neighbouring projects in newest-first order', () => {
    render(<MediaDetailPage />)

    // Each direction appears twice: compact in the title row, full in the footer
    screen
      .getAllByRole('link', { name: /previous.*newer album/i })
      .forEach(l => expect(l).toHaveAttribute('href', '/media/media-3'))
    screen
      .getAllByRole('link', { name: /next.*older film/i })
      .forEach(l => expect(l).toHaveAttribute('href', '/media/media-1'))
  })

  it('still renders the project while the list used for navigation is loading', () => {
    useMediaProjects.mockReturnValue(queryResult({ isLoading: true }))

    render(<MediaDetailPage />)

    expect(screen.getByRole('heading', { level: 1, name: 'Middle Album' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Highlighted Projects' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /previous:/i })).not.toBeInTheDocument()
  })

  it('shows the release date, not the publish date, in the header and highlighted projects', () => {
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
      highlighted: true,
    } as Partial<MediaProject>)
    useMediaProject.mockReturnValue(queryResult({ data: released }))
    useMediaProjects.mockReturnValue(allProjects([released, sibling]))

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
    useParams.mockReturnValue({ slug: 'media-2' })
    useMediaProject.mockReturnValue(queryResult({ data: b }))
    useMediaProjects.mockReturnValue(allProjects([a, c, b]))

    render(<MediaDetailPage />)

    // A compact pair in the title row and the full pair in the footer
    expect(screen.getAllByRole('link', { name: /previous.*newest/i })).toHaveLength(2)
    expect(screen.getAllByRole('link', { name: /next.*oldest/i })).toHaveLength(2)
    const header = screen.getByRole('navigation', { name: 'Previous and next project' })
    expect(within(header).getByRole('link', { name: /previous.*newest/i })).toHaveAttribute(
      'href',
      '/media/media-3'
    )
    expect(within(header).getByRole('link', { name: /next.*oldest/i })).toHaveAttribute(
      'href',
      '/media/media-1'
    )
  })

  it('has no Share Project button', () => {
    render(<MediaDetailPage />)

    expect(screen.queryByRole('button', { name: /share project/i })).not.toBeInTheDocument()
  })

  it('has no Quick Actions card, and still links back to /media from the breadcrumb and pagination', () => {
    render(<MediaDetailPage />)

    expect(screen.queryByRole('heading', { name: 'Quick Actions' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /back to all projects/i })).not.toBeInTheDocument()
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(trail).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(within(trail).getByRole('link', { name: 'Media' })).toHaveAttribute('href', '/media')
    // The type is the badge's job now, not a crumb
    expect(within(trail).queryByText(/music project|audio post/i)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Media' })).toHaveAttribute('href', '/media')
  })
})
