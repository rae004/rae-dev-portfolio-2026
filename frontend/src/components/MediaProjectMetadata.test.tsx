import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import MediaProjectMetadata from './MediaProjectMetadata'
import { makeMediaProject } from '../test/fixtures'

const fullMusic = makeMediaProject({
  project_type: 'Music',
  music_artist_name: 'The Testers',
  music_genre: 'Indie Rock',
  music_record_label: 'Fixture Records',
  music_release_date: '2021-07-04T12:00:00',
  music_duration: '42:10',
  music_studio: 'Studio A',
  music_producer: 'Pat Producer',
  music_artist_website: 'https://thetesters.example.com',
  music_album_names: ['First Light', 'Second Wind'],
  music_songs_list: ['Opening Track', 'Closing Track'],
  music_collaborators: ['Sam Strings'],
  music_album_title: 'Greatest Fixtures',
  music_role: 'Mix Engineer',
  music_credits: ['Casey Credit'],
  music_studios: ['Room B'],
  music_equipment_used: ['Tape Machine'],
  music_online_links: [
    { platform: 'Spotify', url: 'https://open.spotify.com/album/1', type: 'audio' },
  ],
})

const fullAudioPost = makeMediaProject({
  project_type: 'Audio_Post_Production',
  audio_project_name: 'The Long Mix',
  audio_director: 'Dana Director',
  audio_genre: 'Documentary',
  audio_project_type: 'Feature Film',
  audio_release_date: '2019-11-20T12:00:00',
  audio_duration: '1h 32m',
  audio_language: 'English',
  audio_awards: 'Best Sound 2020',
  audio_writers: ['Will Writer'],
  audio_producers: ['Polly Producer'],
  audio_actors: ['Alex Actor'],
  audio_studios: ['Foley House'],
  audio_engineer: 'Erin Engineer',
  audio_sound_designer: 'Sasha Designer',
  audio_distribution: 'Streaming',
  audio_production_company: 'Fixture Films',
  audio_role: 'Re-recording Mixer',
  audio_collaborators: ['Cory Collab'],
  audio_credits: ['Cam Credit'],
  audio_equipment_used: ['Mixing Desk'],
})

describe('MediaProjectMetadata', () => {
  it('explains when a project has no type instead of rendering empty details', () => {
    render(<MediaProjectMetadata project={makeMediaProject({ project_type: null })} />)

    expect(screen.getByText('Project Information')).toBeInTheDocument()
    expect(screen.getByText(/no project type specified/i)).toBeInTheDocument()
    expect(screen.queryByText('Project Details')).not.toBeInTheDocument()
  })

  describe('music projects', () => {
    it('shows every populated music field', () => {
      render(<MediaProjectMetadata project={fullMusic} />)

      expect(screen.getByText('Music')).toHaveClass('badge-primary')
      expect(screen.getByText('The Testers')).toBeInTheDocument()
      expect(screen.getByText('Indie Rock')).toBeInTheDocument()
      expect(screen.getByText('Fixture Records')).toBeInTheDocument()
      expect(screen.getByText('July 4, 2021')).toBeInTheDocument()
      expect(screen.getByText('42:10')).toBeInTheDocument()
      expect(screen.getByText('Studio A')).toBeInTheDocument()
      expect(screen.getByText('Pat Producer')).toBeInTheDocument()
    })

    it('links to the artist website in a new tab', () => {
      render(<MediaProjectMetadata project={fullMusic} />)

      const link = screen.getByRole('link', { name: 'Visit Artist Site' })
      expect(link).toHaveAttribute('href', 'https://thetesters.example.com')
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    })

    it('lists albums, songs and collaborators', () => {
      render(<MediaProjectMetadata project={fullMusic} />)

      expect(screen.getByRole('heading', { level: 3, name: 'Albums' })).toBeInTheDocument()
      expect(screen.getByText('First Light')).toBeInTheDocument()
      expect(screen.getByText('Second Wind')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 3, name: 'Songs' })).toBeInTheDocument()
      expect(screen.getByText('Opening Track')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 3, name: 'Collaborators' })).toBeInTheDocument()
      expect(screen.getByText('Sam Strings')).toBeInTheDocument()
    })

    it('shows comma-separated collaborators as one badge per name', () => {
      render(
        <MediaProjectMetadata
          project={{ ...fullMusic, music_collaborators: ['Terry Caudill, Wesley Wolfe, Howie'] }}
        />
      )

      expect(screen.getByText('Terry Caudill')).toHaveClass('badge')
      expect(screen.getByText('Wesley Wolfe')).toHaveClass('badge')
      expect(screen.getByText('Howie')).toHaveClass('badge')
    })

    it('keeps "&" and "and" credits whole when splitting collaborators', () => {
      render(
        <MediaProjectMetadata
          project={{
            ...fullMusic,
            music_collaborators: ['Jimmy Jam & Terry Lewis, Hall and Oates'],
          }}
        />
      )

      expect(screen.getByText('Jimmy Jam & Terry Lewis')).toHaveClass('badge')
      expect(screen.getByText('Hall and Oates')).toHaveClass('badge')
    })

    it('hides collaborators when the value is only commas and spaces', () => {
      render(<MediaProjectMetadata project={{ ...fullMusic, music_collaborators: [' , ,'] }} />)

      expect(screen.queryByRole('heading', { name: 'Collaborators' })).not.toBeInTheDocument()
    })

    it('shows comma-separated albums and songs as one badge per title', () => {
      render(
        <MediaProjectMetadata
          project={{
            ...fullMusic,
            music_album_names: ['First Light, Second Wind'],
            music_songs_list: ['Opening Track, Closing Track'],
          }}
        />
      )

      for (const text of ['First Light', 'Second Wind', 'Opening Track', 'Closing Track']) {
        expect(screen.getByText(text)).toHaveClass('badge')
      }
    })

    it('leaves an album out of Albums when it repeats the Album row', () => {
      render(
        <MediaProjectMetadata
          project={{
            ...fullMusic,
            music_album_title: 'To the Fallen, Vol. 1',
            music_album_names: ['To the Fallen, Vol. 1'],
            music_songs_list: [],
          }}
        />
      )

      expect(screen.getAllByText('To the Fallen, Vol. 1')).toHaveLength(1)
      expect(screen.queryByRole('heading', { level: 3, name: 'Albums' })).not.toBeInTheDocument()
      expect(screen.queryByText('Vol. 1')).not.toBeInTheDocument()
    })

    it('still lists albums that differ from the Album row', () => {
      render(
        <MediaProjectMetadata
          project={{
            ...fullMusic,
            music_album_title: 'First Light',
            music_album_names: ['First Light', 'Second Wind'],
          }}
        />
      )

      expect(screen.getByRole('heading', { level: 3, name: 'Albums' })).toBeInTheDocument()
      expect(screen.getByText('Second Wind')).toHaveClass('badge')
      expect(screen.getAllByText('First Light')).toHaveLength(1)
    })

    it('shows album text with HTML entities decoded', () => {
      render(
        <MediaProjectMetadata
          project={{
            ...fullMusic,
            music_album_title: 'Final&eacute;: Act One',
            music_album_names: ['Final&eacute;: Act One', 'Rock &amp; Roll'],
          }}
        />
      )

      expect(screen.getAllByText('Finalé: Act One')).toHaveLength(1)
      expect(screen.getByText('Rock & Roll')).toHaveClass('badge')
    })

    it('shows the album title, role, credits, studios and equipment (#420)', () => {
      render(
        <MediaProjectMetadata
          project={{ ...fullMusic, music_equipment_used: ['Tape Machine, Plate Reverb'] }}
        />
      )

      expect(screen.getByText('Album:')).toBeInTheDocument()
      expect(screen.getByText('Greatest Fixtures')).toBeInTheDocument()
      expect(screen.getByText('Role:')).toBeInTheDocument()
      expect(screen.getByText('Mix Engineer')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 3, name: 'Credits' })).toBeInTheDocument()
      expect(screen.getByText('Casey Credit')).toHaveClass('badge')
      expect(screen.getByRole('heading', { level: 3, name: 'Studios' })).toBeInTheDocument()
      expect(screen.getByText('Room B')).toHaveClass('badge')
      expect(screen.getByRole('heading', { level: 3, name: 'Equipment' })).toBeInTheDocument()
      expect(screen.getByText('Tape Machine')).toHaveClass('badge')
      expect(screen.getByText('Plate Reverb')).toHaveClass('badge')
    })

    it('shows nothing extra when the API sends every list empty', () => {
      const { container } = render(
        <MediaProjectMetadata
          project={makeMediaProject({
            project_type: 'Music',
            music_artist_name: 'Solo Act',
            music_album_title: null,
            music_role: null,
            music_album_names: [],
            music_songs_list: [],
            music_collaborators: [],
            music_credits: [],
            music_studios: [],
            music_equipment_used: [],
          })}
        />
      )

      expect(screen.queryAllByRole('heading', { level: 3 })).toHaveLength(0)
      expect(screen.queryByText('Album:')).not.toBeInTheDocument()
      expect(screen.queryByText('Role:')).not.toBeInTheDocument()
      // An empty list must not leak a stray "0" from a length check.
      expect(container.querySelector('.card-body')?.textContent).not.toMatch(/0/)
    })

    it('shows the producer in its own section directly above collaborators (#417)', () => {
      render(<MediaProjectMetadata project={fullMusic} />)

      const headings = screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)
      expect(headings.indexOf('Producer')).toBeGreaterThanOrEqual(0)
      expect(headings.indexOf('Collaborators')).toBe(headings.indexOf('Producer') + 1)
    })

    it('labels comma-separated producers as Producers with one badge per name', () => {
      render(
        <MediaProjectMetadata
          project={{ ...fullMusic, music_producer: 'Pat Producer, Quinn Mixer' }}
        />
      )

      expect(screen.getByRole('heading', { level: 3, name: 'Producers' })).toBeInTheDocument()
      expect(screen.queryByRole('heading', { level: 3, name: 'Producer' })).not.toBeInTheDocument()
      expect(screen.getByText('Pat Producer')).toHaveClass('badge')
      expect(screen.getByText('Quinn Mixer')).toHaveClass('badge')
    })

    it.each(['Jimmy Jam & Terry Lewis', 'Pat Producer and Quinn Mixer'])(
      'keeps "%s" whole as a single Producer credit',
      value => {
        render(<MediaProjectMetadata project={{ ...fullMusic, music_producer: value }} />)

        expect(screen.getByRole('heading', { level: 3, name: 'Producer' })).toBeInTheDocument()
        expect(screen.getByText(value)).toHaveClass('badge')
      }
    )

    it('leaves the Producer section out when no producer is set', () => {
      render(<MediaProjectMetadata project={{ ...fullMusic, music_producer: null }} />)

      expect(screen.queryByRole('heading', { level: 3, name: 'Producer' })).not.toBeInTheDocument()
    })

    it('renders streaming links when the project has them', () => {
      render(<MediaProjectMetadata project={fullMusic} />)

      expect(
        screen.getAllByRole('link').some(link => link.getAttribute('href')?.includes('spotify'))
      ).toBe(true)
    })

    it('leaves out labels and sections for fields WordPress left empty', () => {
      render(
        <MediaProjectMetadata
          project={makeMediaProject({
            project_type: 'Music',
            music_artist_name: 'Solo Act',
            music_album_names: [],
            music_songs_list: null,
            music_online_links: [],
          })}
        />
      )

      expect(screen.getByText('Solo Act')).toBeInTheDocument()
      expect(screen.queryByText('Genre:')).not.toBeInTheDocument()
      expect(screen.queryByText('Label:')).not.toBeInTheDocument()
      expect(screen.queryByText('Release Date:')).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Albums' })).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Songs' })).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Collaborators' })).not.toBeInTheDocument()
      expect(screen.queryByRole('link')).not.toBeInTheDocument()
    })

    it('does not render audio post fields for a music project', () => {
      render(
        <MediaProjectMetadata project={{ ...fullMusic, audio_director: 'Should Not Appear' }} />
      )

      expect(screen.queryByText('Should Not Appear')).not.toBeInTheDocument()
    })
  })

  describe('audio post production projects', () => {
    it('shows every populated audio post field', () => {
      render(<MediaProjectMetadata project={fullAudioPost} />)

      expect(screen.getByText('Audio Post Production')).toHaveClass('badge-secondary')
      expect(screen.getByText('The Long Mix')).toBeInTheDocument()
      expect(screen.getByText('Dana Director')).toBeInTheDocument()
      expect(screen.getByText('Documentary')).toBeInTheDocument()
      expect(screen.getByText('Feature Film')).toBeInTheDocument()
      expect(screen.getByText('November 20, 2019')).toBeInTheDocument()
      expect(screen.getByText('1h 32m')).toBeInTheDocument()
      expect(screen.getByText('English')).toBeInTheDocument()
      expect(screen.getByText('Best Sound 2020')).toBeInTheDocument()
      expect(screen.getByText('Erin Engineer')).toBeInTheDocument()
      expect(screen.getByText('Sasha Designer')).toBeInTheDocument()
      expect(screen.getByText('Streaming')).toBeInTheDocument()
    })

    it('labels several audio producers as Producers, splitting comma-separated names', () => {
      render(
        <MediaProjectMetadata
          project={{ ...fullAudioPost, audio_producers: ['Polly Producer, Quinn Mixer'] }}
        />
      )

      expect(screen.getByRole('heading', { level: 3, name: 'Producers' })).toBeInTheDocument()
      expect(screen.getByText('Polly Producer')).toHaveClass('badge')
      expect(screen.getByText('Quinn Mixer')).toHaveClass('badge')
    })

    it('lists the team under writers, producers, cast and studios', () => {
      render(<MediaProjectMetadata project={fullAudioPost} />)

      expect(screen.getByRole('heading', { level: 3, name: 'Writers' })).toBeInTheDocument()
      expect(screen.getByText('Will Writer')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 3, name: 'Producer' })).toBeInTheDocument()
      expect(screen.getByText('Polly Producer')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 3, name: 'Cast' })).toBeInTheDocument()
      expect(screen.getByText('Alex Actor')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 3, name: 'Studios' })).toBeInTheDocument()
      expect(screen.getByText('Foley House')).toBeInTheDocument()
    })

    it('shows comma-separated writers and cast as one badge per name', () => {
      render(
        <MediaProjectMetadata
          project={{
            ...fullAudioPost,
            audio_writers: ['Will Writer, Wendy Scribe'],
            audio_actors: ['Alex Actor, Ann Player & Co'],
          }}
        />
      )

      expect(screen.getByText('Will Writer')).toHaveClass('badge')
      expect(screen.getByText('Wendy Scribe')).toHaveClass('badge')
      expect(screen.getByText('Alex Actor')).toHaveClass('badge')
      expect(screen.getByText('Ann Player & Co')).toHaveClass('badge')
    })

    it('shows the production company, role, collaborators, credits and equipment (#420)', () => {
      render(<MediaProjectMetadata project={fullAudioPost} />)

      expect(screen.getByText('Production Company:')).toBeInTheDocument()
      expect(screen.getByText('Fixture Films')).toBeInTheDocument()
      expect(screen.getByText('Role:')).toBeInTheDocument()
      expect(screen.getByText('Re-recording Mixer')).toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 3, name: 'Collaborators' })).toBeInTheDocument()
      expect(screen.getByText('Cory Collab')).toHaveClass('badge')
      expect(screen.getByRole('heading', { level: 3, name: 'Credits' })).toBeInTheDocument()
      expect(screen.getByText('Cam Credit')).toHaveClass('badge')
      expect(screen.getByRole('heading', { level: 3, name: 'Equipment' })).toBeInTheDocument()
      expect(screen.getByText('Mixing Desk')).toHaveClass('badge')
    })

    it('shows no divider text when the API sends every audio list empty', () => {
      const { container } = render(
        <MediaProjectMetadata
          project={makeMediaProject({
            project_type: 'Audio_Post_Production',
            audio_director: 'Only Director',
            audio_writers: [],
            audio_producers: [],
            audio_actors: [],
            audio_studios: [],
            audio_collaborators: [],
            audio_credits: [],
            audio_equipment_used: [],
          })}
        />
      )

      expect(screen.queryAllByRole('heading', { level: 3 })).toHaveLength(0)
      expect(container.querySelector('.card-body')?.textContent).not.toMatch(/0/)
    })

    it('does not split studio names that contain a comma', () => {
      render(
        <MediaProjectMetadata project={{ ...fullAudioPost, audio_studios: ['Sound, Inc.'] }} />
      )

      expect(screen.getByText('Sound, Inc.')).toHaveClass('badge')
    })

    it('leaves out sections for fields WordPress left empty', () => {
      render(
        <MediaProjectMetadata
          project={makeMediaProject({
            project_type: 'Audio_Post_Production',
            audio_director: 'Only Director',
            audio_writers: [],
            audio_studios: null,
          })}
        />
      )

      expect(screen.getByText('Only Director')).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Writers' })).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Studios' })).not.toBeInTheDocument()
      expect(screen.queryByText('Audio Engineer:')).not.toBeInTheDocument()
      expect(screen.queryByText('Distribution:')).not.toBeInTheDocument()
    })

    it('never renders streaming links, even if the data carries them', () => {
      render(
        <MediaProjectMetadata
          project={{ ...fullAudioPost, music_online_links: fullMusic.music_online_links }}
        />
      )

      expect(screen.queryByRole('link')).not.toBeInTheDocument()
    })
  })

  describe('pill styling', () => {
    // Free-text values can wrap on a phone, so the pill must grow with them.
    // Outline pills take their text colour from the theme's brand colour, which
    // fails contrast on several themes; filled pills pair it with *-content.
    const expectReadablePill = (text: string) => {
      const pill = screen.getByText(text)
      expect(pill).toHaveClass('badge', 'badge-grow')
      expect(pill).not.toHaveClass('badge-outline')
    }

    it('lets every music pill grow and keeps them filled', () => {
      render(<MediaProjectMetadata project={fullMusic} />)
      for (const text of ['First Light', 'Opening Track', 'Sam Strings']) expectReadablePill(text)
      expect(screen.getByText('Sam Strings')).toHaveClass('badge-neutral')
    })

    it('lets every audio post pill grow and keeps them filled', () => {
      render(<MediaProjectMetadata project={fullAudioPost} />)
      for (const text of ['Will Writer', 'Polly Producer', 'Alex Actor', 'Foley House']) {
        expectReadablePill(text)
      }
      expect(screen.getByText('Foley House')).toHaveClass('badge-neutral')
    })
  })

  describe('sidebar rows and dates', () => {
    const longArtist = 'Libby Larsen, Miklos Rozsa, Joan Tower, Tasha Warren'

    it('keeps the row icon full size when the value is long', () => {
      render(<MediaProjectMetadata project={{ ...fullMusic, music_artist_name: longArtist }} />)
      const value = screen.getByText(longArtist)
      expect(value).toBeInTheDocument()
      const row = value.closest('.flex') as HTMLElement
      expect(row).toHaveClass('items-start')
      expect(row.querySelector('svg')).toHaveClass('shrink-0', 'w-5', 'h-5')
      expect(value.parentElement).toHaveClass('min-w-0')
    })

    it('keeps every row icon from shrinking', () => {
      const { container } = render(<MediaProjectMetadata project={fullAudioPost} />)
      const icons = container.querySelectorAll('svg')
      expect(icons.length).toBeGreaterThan(0)
      icons.forEach(icon => expect(icon).toHaveClass('shrink-0'))
    })

    describe('release dates in a timezone behind UTC', () => {
      // vi.stubEnv sets process.env.TZ without naming the Node global, which
      // the app's browser-only TypeScript config does not know about.
      beforeEach(() => {
        vi.stubEnv('TZ', 'America/New_York')
      })
      afterEach(() => {
        vi.unstubAllEnvs()
      })

      it('shows 2009-01-01 as January 1, 2009 for a music project', () => {
        render(
          <MediaProjectMetadata project={{ ...fullMusic, music_release_date: '2009-01-01' }} />
        )
        expect(screen.getByText('January 1, 2009')).toBeInTheDocument()
      })

      it('shows 2009-01-01 as January 1, 2009 for an audio post project', () => {
        render(
          <MediaProjectMetadata project={{ ...fullAudioPost, audio_release_date: '2009-01-01' }} />
        )
        expect(screen.getByText('January 1, 2009')).toBeInTheDocument()
      })
    })
  })
})
