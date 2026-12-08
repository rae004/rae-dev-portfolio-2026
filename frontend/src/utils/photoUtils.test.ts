import { describe, it, expect } from 'vitest'
import {
  buildSrcSet,
  formatPhotoCount,
  layoutJustifiedRows,
  photoAltText,
  pickSize,
} from './photoUtils'
import type { Photo } from '../types/wordpress'

const makePhoto = (overrides: Partial<Photo> = {}): Photo => ({
  id: 1,
  url: 'https://cdn.test/full.jpg',
  width: 2560,
  height: 1707,
  alt: '',
  sizes: [
    { url: 'https://cdn.test/768.jpg', width: 768, height: 512 },
    { url: 'https://cdn.test/1024.jpg', width: 1024, height: 683 },
    { url: 'https://cdn.test/full.jpg', width: 2560, height: 1707 },
  ],
  ...overrides,
})

describe('buildSrcSet', () => {
  it('lists each rendition with its width descriptor', () => {
    expect(buildSrcSet(makePhoto().sizes)).toBe(
      'https://cdn.test/768.jpg 768w, https://cdn.test/1024.jpg 1024w, https://cdn.test/full.jpg 2560w'
    )
  })

  it('is empty when there are no renditions', () => {
    expect(buildSrcSet([])).toBe('')
  })
})

describe('pickSize', () => {
  it('picks the smallest rendition that is wide enough', () => {
    expect(pickSize(makePhoto(), 900).width).toBe(1024)
    expect(pickSize(makePhoto(), 768).width).toBe(768)
    expect(pickSize(makePhoto(), 1).width).toBe(768)
  })

  it('falls back to the largest rendition when none is wide enough', () => {
    expect(pickSize(makePhoto(), 5000).width).toBe(2560)
  })

  it('does not depend on the order the renditions arrive in', () => {
    const photo = makePhoto()
    photo.sizes.reverse()

    expect(pickSize(photo, 900).width).toBe(1024)
  })

  it('uses the photo itself when it has no renditions listed', () => {
    expect(pickSize(makePhoto({ sizes: [] }), 900)).toEqual({
      url: 'https://cdn.test/full.jpg',
      width: 2560,
      height: 1707,
    })
  })
})

describe('photoAltText', () => {
  it('uses the alt text from WordPress when there is one', () => {
    expect(photoAltText({ alt: 'Sunset over the bay' }, 'Travel', 3, 80)).toBe(
      'Sunset over the bay'
    )
  })

  it('names a photo by theme and position when it has no alt text', () => {
    expect(photoAltText({ alt: '' }, 'Travel', 12, 80)).toBe('Travel, photo 12 of 80')
  })

  it('treats whitespace-only alt text as missing', () => {
    expect(photoAltText({ alt: '   ' }, 'Family', 1, 5)).toBe('Family, photo 1 of 5')
  })
})

describe('formatPhotoCount', () => {
  it('pluralises', () => {
    expect(formatPhotoCount(0)).toBe('0 photos')
    expect(formatPhotoCount(1)).toBe('1 photo')
    expect(formatPhotoCount(60)).toBe('60 photos')
  })
})

describe('layoutJustifiedRows', () => {
  const landscape = { width: 3000, height: 2000 } // 1.5
  const portrait = { width: 2000, height: 3000 } // 0.667
  const square = { width: 2400, height: 2400 } // 1
  const options = { containerWidth: 1000, targetRowHeight: 200, gap: 10 }

  const rowWidth = (row: { items: { width: number }[] }, gap: number) =>
    row.items.reduce((sum, item) => sum + item.width, 0) + gap * (row.items.length - 1)

  it('returns no rows for no photos', () => {
    expect(layoutJustifiedRows([], options)).toEqual([])
  })

  it('returns no rows until the container has a width', () => {
    expect(layoutJustifiedRows([landscape], { ...options, containerWidth: 0 })).toEqual([])
  })

  it('makes every full row span the container width exactly', () => {
    const photos = Array.from({ length: 23 }, (_, i) => [landscape, portrait, square][i % 3])

    const rows = layoutJustifiedRows(photos, options)

    expect(rows.length).toBeGreaterThan(2)
    rows.slice(0, -1).forEach(row => {
      expect(rowWidth(row, options.gap)).toBeCloseTo(options.containerWidth, 6)
    })
  })

  it('keeps every photo at its own proportions (nothing cropped)', () => {
    const photos = [landscape, portrait, square, landscape, portrait, landscape, square]

    const rows = layoutJustifiedRows(photos, options)

    rows
      .flatMap(row => row.items)
      .forEach(placed => {
        expect(placed.width / placed.height).toBeCloseTo(placed.item.width / placed.item.height, 6)
      })
  })

  it('gives every photo in a row the same height', () => {
    const rows = layoutJustifiedRows([landscape, portrait, square, landscape, portrait], options)

    rows.forEach(row => {
      row.items.forEach(placed => expect(placed.height).toBe(row.height))
    })
  })

  it('places every photo exactly once, in order', () => {
    const photos = Array.from({ length: 17 }, (_, i) => ({ ...landscape, id: i }))

    const rows = layoutJustifiedRows(photos, options)

    expect(rows.flatMap(row => row.items.map(placed => placed.index))).toEqual(
      photos.map((_, i) => i)
    )
    expect(rows.flatMap(row => row.items.map(placed => placed.item.id))).toEqual(
      photos.map(photo => photo.id)
    )
  })

  it('keeps full rows close to the target height', () => {
    const photos = Array.from({ length: 30 }, (_, i) => [landscape, portrait, square][i % 3])

    const rows = layoutJustifiedRows(photos, options)

    rows.slice(0, -1).forEach(row => {
      expect(row.height).toBeGreaterThan(options.targetRowHeight * 0.75)
      expect(row.height).toBeLessThan(options.targetRowHeight * 1.35)
    })
  })

  it('averages out near the target height rather than always falling short of it', () => {
    const photos = Array.from({ length: 60 }, (_, i) => [landscape, portrait, square][i % 3])

    const full = layoutJustifiedRows(photos, options).slice(0, -1)
    const average = full.reduce((sum, row) => sum + row.height, 0) / full.length

    expect(average).toBeGreaterThan(options.targetRowHeight * 0.9)
    expect(average).toBeLessThan(options.targetRowHeight * 1.15)
    // Some rows come out taller than the target and some shorter.
    expect(full.some(row => row.height > options.targetRowHeight)).toBe(true)
    expect(full.some(row => row.height < options.targetRowHeight)).toBe(true)
  })

  it('leaves a short last row at the target height instead of stretching it', () => {
    // Five landscapes fill a row with one over; that one must not be scaled
    // up to fill 1000px.
    const rows = layoutJustifiedRows(Array(5).fill(landscape), {
      containerWidth: 1000,
      targetRowHeight: 200,
      gap: 0,
    })
    const last = rows[rows.length - 1]

    expect(rows[0].items.length).toBeGreaterThan(1)
    expect(last.items.length).toBeLessThan(rows[0].items.length)
    expect(last.height).toBe(200)
    last.items.forEach(placed => expect(placed.width).toBeCloseTo(300, 6))
  })

  it('shrinks a single photo wider than the container to fit', () => {
    const rows = layoutJustifiedRows([landscape], { ...options, containerWidth: 240 })

    expect(rows).toHaveLength(1)
    expect(rows[0].items[0].width).toBeCloseTo(240, 6)
    expect(rows[0].height).toBeCloseTo(160, 6)
  })

  it('fits narrow screens by putting fewer photos in each row', () => {
    const photos = Array(12).fill(landscape)

    const wide = layoutJustifiedRows(photos, { ...options, containerWidth: 1200 })
    const narrow = layoutJustifiedRows(photos, { ...options, containerWidth: 360 })

    expect(narrow.length).toBeGreaterThan(wide.length)
    expect(Math.max(...narrow.map(row => row.items.length))).toBeLessThan(
      Math.max(...wide.map(row => row.items.length))
    )
  })

  it('caps how tall a stretched row can get', () => {
    // Two portraits then a panorama: the panorama closes the row, so the two
    // portraits alone would have to grow very tall to fill 2000px.
    const rows = layoutJustifiedRows([portrait, { width: 4000, height: 1000 }, landscape], {
      containerWidth: 2000,
      targetRowHeight: 200,
      gap: 0,
      maxRowHeight: 320,
    })

    rows.forEach(row => expect(row.height).toBeLessThanOrEqual(320))
  })

  it('survives photos with missing or zero dimensions', () => {
    const rows = layoutJustifiedRows(
      [{ width: 0, height: 0 }, landscape, { width: Number.NaN, height: 100 }],
      options
    )

    rows
      .flatMap(row => row.items)
      .forEach(placed => {
        expect(Number.isFinite(placed.width)).toBe(true)
        expect(placed.width).toBeGreaterThan(0)
      })
  })

  it('stops an extreme panorama from flattening its row', () => {
    const rows = layoutJustifiedRows([{ width: 20000, height: 1000 }, landscape], options)

    expect(rows[0].height).toBeGreaterThan(100)
  })

  it('gives the same result for the same input', () => {
    const photos = [landscape, portrait, square, landscape]

    expect(layoutJustifiedRows(photos, options)).toEqual(layoutJustifiedRows(photos, options))
  })
})
