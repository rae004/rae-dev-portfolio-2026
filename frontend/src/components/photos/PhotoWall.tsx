import React, { useMemo } from 'react'
import type { Photo } from '../../types/wordpress'
import { useElementWidth } from '../../hooks/useElementWidth'
import { layoutJustifiedRows, photoAltText } from '../../utils/photoUtils'
import PhotoImage from './PhotoImage'
import Reveal from './Reveal'

interface PhotoWallProps {
  photos: Photo[]
  /** The theme's title, used to name photos that have no alt text. */
  themeTitle: string
  /** How many photos the theme has in all, including pages not loaded yet. */
  total: number
  /** A photo was activated: its index in `photos`, and the button pressed. */
  onOpen: (index: number, trigger: HTMLElement) => void
}

// Space between photos, in pixels. Matches Tailwind's gap-2.
const GAP = 8

// Row height to aim for at a given wall width: shorter rows on a phone so a
// row still holds two or three photos.
const targetRowHeightFor = (width: number): number => {
  if (width < 480) return 150
  if (width < 900) return 210
  return 280
}

/**
 * A theme's photos as a justified wall: rows that each span the full width,
 * with every photo at its natural proportions.
 *
 * Each photo is a button that opens it in the lightbox. Rows fade in as they
 * scroll into view.
 */
const PhotoWall: React.FC<PhotoWallProps> = ({ photos, themeTitle, total, onOpen }) => {
  const [wallRef, width] = useElementWidth<HTMLDivElement>()

  const rows = useMemo(
    () =>
      layoutJustifiedRows(photos, {
        containerWidth: width,
        targetRowHeight: targetRowHeightFor(width),
        gap: GAP,
      }),
    [photos, width]
  )

  return (
    <div ref={wallRef} className='flex flex-col gap-2' data-testid='photo-wall'>
      {rows.map((row, rowIndex) => (
        // Keyed by the first photo so a row keeps its identity (and its
        // "already revealed" state) as later pages are appended.
        <Reveal key={row.items[0].item.id} className='flex gap-2'>
          {row.items.map(({ item: photo, index, width: itemWidth, height }) => (
            <button
              key={photo.id}
              type='button'
              onClick={event => onOpen(index, event.currentTarget)}
              style={{ width: itemWidth, height }}
              className='group relative shrink-0 cursor-zoom-in overflow-hidden rounded-lg bg-base-300 focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-primary'
            >
              <PhotoImage
                photo={photo}
                alt={photoAltText(photo, themeTitle, index + 1, total)}
                sizes={`${Math.ceil(itemWidth)}px`}
                // The first two rows are on screen when the page opens, and
                // the very first photo is the largest thing painted first.
                eager={rowIndex < 2}
                priority={index === 0}
                className='h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-[1.03]'
              />
            </button>
          ))}
        </Reveal>
      ))}
    </div>
  )
}

export default PhotoWall
