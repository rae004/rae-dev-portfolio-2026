import type { Photo, PhotoSize } from '../types/wordpress'

/**
 * Helpers for the Photos pages: responsive image attributes, accessible
 * names, and the justified-row layout of a theme's wall.
 */

/** `srcset` listing every rendition of a photo by its pixel width. */
export function buildSrcSet(sizes: PhotoSize[]): string {
  return sizes.map(size => `${size.url} ${size.width}w`).join(', ')
}

/**
 * The smallest rendition at least `minWidth` pixels wide, or the largest one
 * if none is that wide. Used where a single URL is needed rather than a
 * `srcset` (the lightbox, preloading).
 */
export function pickSize(photo: Photo, minWidth: number): PhotoSize {
  const sorted = [...photo.sizes].sort((a, b) => a.width - b.width)
  const fallback: PhotoSize = { url: photo.url, width: photo.width, height: photo.height }
  if (sorted.length === 0) return fallback
  return sorted.find(size => size.width >= minWidth) ?? sorted[sorted.length - 1]
}

/**
 * Accessible name for a photo. The alt text written in WordPress wins; a
 * photo without one is named by its theme and position, since the Photos
 * pages show no captions to fall back on.
 */
export function photoAltText(
  photo: Pick<Photo, 'alt'>,
  themeTitle: string,
  position: number,
  total: number
): string {
  const alt = photo.alt.trim()
  if (alt) return alt
  return `${themeTitle}, photo ${position} of ${total}`
}

/** "1 photo", "60 photos". */
export function formatPhotoCount(count: number): string {
  return `${count} ${count === 1 ? 'photo' : 'photos'}`
}

export interface JustifiedItem<T> {
  item: T
  /** Index of the item in the list that was laid out. */
  index: number
  width: number
  height: number
}

export interface JustifiedRow<T> {
  height: number
  items: JustifiedItem<T>[]
}

export interface JustifiedLayoutOptions {
  /** Width available to each row, in pixels. */
  containerWidth: number
  /** Row height to aim for. Rows end up a little shorter or taller. */
  targetRowHeight: number
  /** Space between photos in a row, in pixels. */
  gap: number
  /**
   * Tallest a row may grow when stretched to fill the width. A row with one
   * or two photos would otherwise become enormous on a wide screen.
   */
  maxRowHeight?: number
}

// Aspect ratio (width / height), guarded against missing or zero dimensions
// and clamped so one extreme panorama or sliver cannot wreck a row.
const aspectRatio = (photo: { width: number; height: number }): number => {
  if (!(photo.width > 0) || !(photo.height > 0)) return 1
  return Math.min(Math.max(photo.width / photo.height, 0.4), 3.5)
}

/**
 * Lay photos out in rows that each fill the container width exactly, keeping
 * every photo's proportions (nothing is cropped).
 *
 * Photos are added to a row at the target height until one overflows the
 * width. The row is then closed either with or without that photo, whichever
 * leaves its height closer to the target, and scaled to fit exactly.
 * The last row is left at the target height rather than stretched, so a
 * couple of leftover photos are not blown up to fill the line.
 *
 * Pure: the same input always gives the same rows.
 */
export function layoutJustifiedRows<T extends { width: number; height: number }>(
  items: T[],
  { containerWidth, targetRowHeight, gap, maxRowHeight }: JustifiedLayoutOptions
): JustifiedRow<T>[] {
  if (items.length === 0 || !(containerWidth > 0) || !(targetRowHeight > 0)) {
    return []
  }

  const tallest = maxRowHeight ?? targetRowHeight * 1.6
  const rows: JustifiedRow<T>[] = []

  const closeRow = (pending: { item: T; index: number; ratio: number }[], isLast: boolean) => {
    const ratioSum = pending.reduce((sum, entry) => sum + entry.ratio, 0)
    const available = containerWidth - gap * (pending.length - 1)
    // Height at which these photos, side by side, span the available width.
    const fitted = available / ratioSum
    // A full row takes the fitted height. The last row keeps the target
    // height unless it is already wide enough to need shrinking to fit.
    const height = isLast ? Math.min(fitted, targetRowHeight) : Math.min(fitted, tallest)

    rows.push({
      height,
      items: pending.map(entry => ({
        item: entry.item,
        index: entry.index,
        width: height * entry.ratio,
        height,
      })),
    })
  }

  let pending: { item: T; index: number; ratio: number }[] = []
  let ratioSum = 0

  // Height at which a set of photos, side by side, spans the container.
  const fittedHeight = (count: number, ratios: number) =>
    (containerWidth - gap * (count - 1)) / ratios

  items.forEach((item, index) => {
    const ratio = aspectRatio(item)
    pending.push({ item, index, ratio })
    ratioSum += ratio

    const widthAtTarget = ratioSum * targetRowHeight + gap * (pending.length - 1)
    if (widthAtTarget < containerWidth) {
      return
    }

    // This photo overflows the row. Either squeeze it in (a shorter row) or
    // leave it for the next row (a taller one): take whichever lands closer
    // to the target height, so rows hover around the target instead of
    // always coming out shorter than it.
    if (pending.length > 1) {
      const withIt = fittedHeight(pending.length, ratioSum)
      const withoutIt = fittedHeight(pending.length - 1, ratioSum - ratio)
      const preferWithout =
        withoutIt <= tallest &&
        Math.abs(withoutIt - targetRowHeight) < Math.abs(withIt - targetRowHeight)

      if (preferWithout) {
        const carried = pending.pop()!
        closeRow(pending, false)
        pending = [carried]
        ratioSum = carried.ratio
        return
      }
    }

    closeRow(pending, false)
    pending = []
    ratioSum = 0
  })

  if (pending.length > 0) {
    closeRow(pending, true)
  }

  return rows
}
