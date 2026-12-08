import type { CSSProperties, ReactNode } from 'react'
import type { StreamingLink } from '../types/wordpress'
import {
  SpotifyIcon,
  AppleMusicIcon,
  YouTubeIcon,
  SoundCloudIcon,
  AmazonMusicIcon,
  BandcampIcon,
  TidalIcon,
  DeezerIcon,
  GenericMusicIcon,
} from './icons/SocialIcons'
import { MusicIcon, VideoIcon } from './icons'
import { detectProvider, type StreamingProviderId } from '../utils/streamingProvider'

interface StreamingLinksProps {
  links: StreamingLink[]
  title?: string
}

// Brand background and the icon colour on top of it. Each pair keeps at least
// 3:1 contrast (the WCAG minimum for graphics). Unknown providers use the
// theme's primary colour.
const PROVIDER_STYLE: Record<StreamingProviderId, { bg: string; fg: string } | null> = {
  spotify: { bg: '#1DB954', fg: '#000000' },
  apple: { bg: '#000000', fg: '#FFFFFF' },
  youtube: { bg: '#FF0000', fg: '#FFFFFF' },
  soundcloud: { bg: '#FF5500', fg: '#000000' },
  amazon: { bg: '#00A8E1', fg: '#000000' },
  bandcamp: { bg: '#1DA0C3', fg: '#000000' },
  tidal: { bg: '#000000', fg: '#FFFFFF' },
  deezer: { bg: '#A238FF', fg: '#FFFFFF' },
  generic: null,
}

const PROVIDER_ICON: Record<StreamingProviderId, ReactNode> = {
  spotify: <SpotifyIcon size='md' />,
  apple: <AppleMusicIcon size='md' />,
  youtube: <YouTubeIcon size='md' />,
  soundcloud: <SoundCloudIcon size='md' />,
  amazon: <AmazonMusicIcon size='md' />,
  bandcamp: <BandcampIcon size='md' />,
  tidal: <TidalIcon size='md' />,
  deezer: <DeezerIcon size='md' />,
  generic: <GenericMusicIcon size='md' />,
}

const StreamingLinks = ({ links, title = 'Listen Online' }: StreamingLinksProps) => {
  if (!links || links.length === 0) {
    return null
  }

  return (
    <div className='card bg-base-100 shadow-xl'>
      <div className='card-body'>
        <h2 className='card-title text-xl mb-4'>{title}</h2>
        <div className='divider'></div>

        <div className='flex flex-wrap gap-3'>
          {links.map((link, index) => {
            const provider = detectProvider(link.url, link.platform)
            const style = PROVIDER_STYLE[provider.id]
            const isVideo = link.type === 'video'
            const label = `Listen on ${provider.name}${isVideo ? ' (video)' : ''}`
            const buttonStyle: CSSProperties | undefined = style
              ? { backgroundColor: style.bg, color: style.fg, borderColor: style.bg }
              : undefined

            return (
              <a
                key={index}
                href={link.url}
                target='_blank'
                rel='noopener noreferrer'
                aria-label={label}
                title={label}
                style={buttonStyle}
                className={`btn relative h-12 min-h-12 w-12 p-0 hover:brightness-110 ${
                  style ? '' : 'btn-primary'
                }`}
              >
                {PROVIDER_ICON[provider.id]}
                {isVideo && (
                  <span
                    aria-hidden='true'
                    className='absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-base-100 text-base-content shadow'
                  >
                    <VideoIcon size='sm' />
                  </span>
                )}
              </a>
            )
          })}
        </div>

        <div className='mt-4 text-sm text-base-content/80'>
          {links.filter(link => link.type === 'audio').length > 0 && (
            <div className='flex items-center gap-1'>
              <MusicIcon size='sm' />
              <span>
                Audio available on {links.filter(link => link.type === 'audio').length} platform
                {links.filter(link => link.type === 'audio').length !== 1 ? 's' : ''}
              </span>
            </div>
          )}
          {links.filter(link => link.type === 'video').length > 0 && (
            <div className='flex items-center gap-1 mt-1'>
              <VideoIcon size='sm' />
              <span>
                Video available on {links.filter(link => link.type === 'video').length} platform
                {links.filter(link => link.type === 'video').length !== 1 ? 's' : ''}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default StreamingLinks
