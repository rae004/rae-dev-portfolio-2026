import { describe, it, expect } from 'vitest'
import { detectProvider } from './streamingProvider'

describe('detectProvider', () => {
  const byHost: Array<[string, string, string]> = [
    ['https://open.spotify.com/album/1', 'spotify', 'Spotify'],
    ['https://spotify.link/abc', 'spotify', 'Spotify'],
    ['https://music.apple.com/us/album/x/1', 'apple', 'Apple Music'],
    ['https://itunes.apple.com/us/album/x/1', 'apple', 'Apple Music'],
    ['https://podcasts.apple.com/us/podcast/x/1', 'apple', 'Apple Music'],
    ['https://www.youtube.com/watch?v=x', 'youtube', 'YouTube'],
    ['https://youtu.be/x', 'youtube', 'YouTube'],
    ['https://music.youtube.com/watch?v=x', 'youtube', 'YouTube'],
    ['https://soundcloud.com/a/b', 'soundcloud', 'SoundCloud'],
    ['https://music.amazon.com/albums/x', 'amazon', 'Amazon Music'],
    ['https://music.amazon.co.uk/albums/x', 'amazon', 'Amazon Music'],
    ['https://www.amazon.de/dp/x', 'amazon', 'Amazon Music'],
    ['https://artist.bandcamp.com/album/x', 'bandcamp', 'Bandcamp'],
    ['https://tidal.com/album/1', 'tidal', 'Tidal'],
    ['https://listen.tidal.com/album/1', 'tidal', 'Tidal'],
    ['https://www.deezer.com/album/1', 'deezer', 'Deezer'],
    ['https://deezer.page.link/x', 'deezer', 'Deezer'],
  ]

  it.each(byHost)('maps %s to %s', (url, id, name) => {
    expect(detectProvider(url, '')).toEqual({ id, name })
  })

  it('trusts the URL over a contradicting platform name', () => {
    expect(detectProvider('https://open.spotify.com/x', 'Apple Music').id).toBe('spotify')
    expect(detectProvider('https://music.apple.com/x', 'Spotify').id).toBe('apple')
    expect(detectProvider('https://youtu.be/x', 'SoundCloud').id).toBe('youtube')
    expect(detectProvider('https://soundcloud.com/x', 'YouTube').id).toBe('soundcloud')
    expect(detectProvider('https://tidal.com/x', 'Deezer').id).toBe('tidal')
  })

  it('does not match look-alike hosts', () => {
    expect(detectProvider('https://notspotify.com/x', '').id).toBe('generic')
    expect(detectProvider('https://spotify.com.evil.example/x', '').id).toBe('generic')
    expect(detectProvider('https://www.apple.com/', '').id).toBe('generic')
  })

  it('falls back to the platform name for unknown hosts', () => {
    expect(detectProvider('https://example.com/x', 'Spotify').id).toBe('spotify')
    expect(detectProvider('https://example.com/x', 'My Label')).toEqual({
      id: 'generic',
      name: 'My Label',
    })
  })

  it('uses the host when there is no name, and tolerates bad URLs', () => {
    expect(detectProvider('https://www.example.com/x', '')).toEqual({
      id: 'generic',
      name: 'example.com',
    })
    expect(detectProvider('not a url', 'Apple Music').id).toBe('apple')
    expect(detectProvider('', '')).toEqual({ id: 'generic', name: 'Listen' })
  })
})
