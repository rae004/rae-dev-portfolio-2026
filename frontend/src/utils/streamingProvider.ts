export type StreamingProviderId =
  | 'spotify'
  | 'apple'
  | 'youtube'
  | 'soundcloud'
  | 'amazon'
  | 'bandcamp'
  | 'tidal'
  | 'deezer'
  | 'generic'

export interface StreamingProvider {
  id: StreamingProviderId
  name: string
}

const PROVIDER_NAMES: Record<Exclude<StreamingProviderId, 'generic'>, string> = {
  spotify: 'Spotify',
  apple: 'Apple Music',
  youtube: 'YouTube',
  soundcloud: 'SoundCloud',
  amazon: 'Amazon Music',
  bandcamp: 'Bandcamp',
  tidal: 'Tidal',
  deezer: 'Deezer',
}

const hostIs = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`)

const parseHost = (url: string): string => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/\.$/, '')
  } catch {
    return ''
  }
}

const providerFromHost = (host: string): Exclude<StreamingProviderId, 'generic'> | null => {
  if (!host) return null
  if (hostIs(host, 'spotify.com') || hostIs(host, 'spotify.link')) return 'spotify'
  if (hostIs(host, 'apple.com')) {
    // Only the music-related Apple hosts; apple.com itself is not a provider.
    const first = host.split('.')[0]
    return ['music', 'itunes', 'podcasts', 'geo', 'embed'].includes(first) ? 'apple' : null
  }
  if (hostIs(host, 'youtube.com') || hostIs(host, 'youtu.be')) return 'youtube'
  if (hostIs(host, 'soundcloud.com')) return 'soundcloud'
  if (
    /(^|\.)amazon\.(com|co\.uk|co\.jp|de|fr|it|es|ca|com\.au|com\.br|com\.mx|in|nl|se|pl)$/.test(
      host
    )
  )
    return 'amazon'
  if (hostIs(host, 'bandcamp.com')) return 'bandcamp'
  if (hostIs(host, 'tidal.com')) return 'tidal'
  if (hostIs(host, 'deezer.com') || hostIs(host, 'deezer.page.link')) return 'deezer'
  return null
}

const providerFromName = (platform: string): Exclude<StreamingProviderId, 'generic'> | null => {
  const name = platform.toLowerCase()
  if (name.includes('spotify')) return 'spotify'
  if (name.includes('apple') || name.includes('itunes')) return 'apple'
  if (name.includes('youtube')) return 'youtube'
  if (name.includes('soundcloud')) return 'soundcloud'
  if (name.includes('amazon')) return 'amazon'
  if (name.includes('bandcamp')) return 'bandcamp'
  if (name.includes('tidal')) return 'tidal'
  if (name.includes('deezer')) return 'deezer'
  return null
}

/**
 * Decide which provider a streaming link really points to. The URL host wins;
 * the typed platform name is only used when the host is not a known provider.
 */
export const detectProvider = (url: string, platform = ''): StreamingProvider => {
  const host = parseHost(url)
  const id = providerFromHost(host)
  if (id) return { id, name: PROVIDER_NAMES[id] }

  const byName = providerFromName(platform)
  if (byName) return { id: byName, name: PROVIDER_NAMES[byName] }

  return { id: 'generic', name: platform.trim() || host.replace(/^www\./, '') || 'Listen' }
}
