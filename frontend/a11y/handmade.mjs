// States the dev site has no data for, written by hand from the types in
// src/types/wordpress.ts. Everything here is invented sample text.
import { placeholderUrl } from './placeholder.mjs'

const post = (id, slug, title, extra) => ({
  id,
  date: '2024-03-01T10:00:00',
  date_gmt: '2024-03-01T10:00:00',
  guid: { rendered: `https://example.test/?p=${id}` },
  modified: '2024-03-01T10:00:00',
  modified_gmt: '2024-03-01T10:00:00',
  slug,
  status: 'publish',
  type: 'media-project',
  link: `https://example.test/media-projects/${slug}/`,
  title: { rendered: title },
  content: { rendered: '<p>Sample description for the accessibility scan.</p>', protected: false },
  excerpt: { rendered: '<p>Sample excerpt.</p>', protected: false },
  featured_media: 0,
  template: '',
  meta: [],
  featured_image_url: placeholderUrl(640, 360),
  related_skills: [],
  gallery: [],
  ...extra,
})

const gallery = [1, 2].map(n => ({
  id: 9100 + n,
  url: placeholderUrl(1200, 800),
  thumbnail_url: placeholderUrl(300, 200),
  alt: `Studio photo ${n}`,
  caption: `Studio photo ${n}`,
  width: 1200,
  height: 800,
}))

export const handmade = {
  media: [
    // A music project with collaborators, streaming links and a gallery.
    post(9001, 'sample-album', 'Sample Album', {
      project_type: 'Music',
      music_artist_name: 'The Sample Band',
      music_album_names: ['Sample Album'],
      music_songs_list: ['Opening Track', 'Second Song', 'Closing Track'],
      music_release_date: '2019-05-17',
      music_artist_website: 'https://band.example.test/',
      music_online_links: [
        { platform: 'Spotify', url: 'https://spotify.example.test/album', type: 'audio' },
        { platform: 'Apple Music', url: 'https://music.example.test/album', type: 'audio' },
        { platform: 'YouTube', url: 'https://video.example.test/watch', type: 'video' },
      ],
      music_genre: 'Indie Rock',
      music_record_label: 'Sample Records',
      music_duration: '42:10',
      music_studio: 'Sample Sound Studios',
      music_producer: 'Alex Producer',
      music_collaborators: ['Jamie Drums', 'Sam Bass', 'Riley Keys'],
      gallery,
    }),
    // Audio post production projects, fully filled in and a sparse one.
    post(9002, 'sample-feature-film', 'Sample Feature Film', {
      project_type: 'Audio_Post_Production',
      audio_project_name: 'Sample Feature Film',
      audio_director: 'Casey Director',
      audio_writers: ['Morgan Writer', 'Taylor Scribe'],
      audio_producers: ['Jordan Producer'],
      audio_actors: ['Avery Actor', 'Quinn Player'],
      audio_studios: ['Sample Post Studios', 'Example Sound Works'],
      audio_genre: 'Drama',
      audio_release_date: '2021-09-10',
      audio_project_type: 'Feature Film',
      audio_duration: '1h 48m',
      audio_language: 'English',
      audio_engineer: 'Robin Engineer',
      audio_sound_designer: 'Drew Designer',
      audio_awards: 'Best Sound, Sample Film Festival',
      audio_distribution: 'Theatrical and streaming',
      gallery,
    }),
    post(9003, 'sample-short', 'Sample Short', {
      project_type: 'Audio_Post_Production',
      audio_project_name: 'Sample Short',
      audio_director: 'Casey Director',
      audio_studios: ['Sample Post Studios'],
      audio_genre: 'Comedy',
      audio_release_date: '2022-02-01',
    }),
  ],
  socialLinks: {
    social_links: [
      {
        id: 'a',
        label: 'LinkedIn',
        url: 'https://linkedin.example.test/in/sample',
        platform: 'linkedin',
        order: 1,
        enabled: true,
      },
      {
        id: 'b',
        label: 'GitHub',
        url: 'https://github.example.test/sample',
        platform: 'github',
        order: 2,
        enabled: true,
      },
      {
        id: 'c',
        label: 'Email',
        url: 'mailto:hello@example.test',
        platform: 'email',
        order: 3,
        enabled: true,
      },
    ],
    total: 3,
    max_allowed: 9,
    enabled_only: true,
    limit_applied: 9,
  },
}
