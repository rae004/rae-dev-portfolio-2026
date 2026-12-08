import React, { useCallback, useState } from 'react'
import type { Photo } from '../../types/wordpress'
import { buildSrcSet } from '../../utils/photoUtils'

interface PhotoImageProps {
  photo: Photo
  alt: string
  /** The `sizes` attribute: how wide the image is displayed. */
  sizes: string
  className?: string
  /** Load straight away instead of lazily. For images in the first screen. */
  eager?: boolean
  /**
   * Fetch ahead of the page's other images. For the one image that is the
   * main content of the first screen; implies `eager`.
   */
  priority?: boolean
}

/**
 * A responsive photo.
 *
 * The browser picks a rendition from `srcset` to suit the displayed width
 * and screen density, and reserves the right space from `width`/`height`
 * before anything loads, so the page does not shift. Off-screen photos load
 * lazily. The photo fades in once decoded instead of painting in strips
 * (not for visitors who prefer reduced motion).
 */
const PhotoImage: React.FC<PhotoImageProps> = ({
  photo,
  alt,
  sizes,
  className = '',
  eager = false,
  priority = false,
}) => {
  const [loaded, setLoaded] = useState(false)

  // A photo already in the browser cache can finish loading before React
  // attaches onLoad, which would leave it invisible. Check on mount as well.
  const ref = useCallback((node: HTMLImageElement | null) => {
    if (node?.complete && node.naturalWidth > 0) {
      setLoaded(true)
    }
  }, [])

  return (
    <img
      ref={ref}
      src={photo.url}
      srcSet={photo.sizes.length > 0 ? buildSrcSet(photo.sizes) : undefined}
      sizes={sizes}
      width={photo.width}
      height={photo.height}
      alt={alt}
      loading={eager || priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding='async'
      onLoad={() => setLoaded(true)}
      // A photo that fails to load should show its alt text, not stay hidden.
      onError={() => setLoaded(true)}
      data-loaded={loaded}
      className={`motion-safe:transition-opacity motion-safe:duration-500 ${
        loaded ? '' : 'motion-safe:opacity-0'
      } ${className}`}
    />
  )
}

export default PhotoImage
