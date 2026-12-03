import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useAlbumArtPreload, whenImageReady } from './useAlbumArtPreload'
import type { Song } from './songs'

// jsdom never loads images, so stand in an Image whose loading the test drives.
class FakeImage {
  static instances: FakeImage[] = []
  static cached = false
  src = ''
  decoding = ''
  complete = FakeImage.cached
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor() {
    FakeImage.instances.push(this)
  }
}

const label = { color: '#000000', recordLabel: 'Label', year: 2000 }
const songs: Song[] = [
  {
    id: 'a',
    title: 'A',
    artist: 'A',
    youtubeId: 'a',
    label,
    albumArt: { url: '/a.webp', alt: '' },
  },
  { id: 'b', title: 'B', artist: 'B', youtubeId: 'b', label },
  {
    id: 'c',
    title: 'C',
    artist: 'C',
    youtubeId: 'c',
    label,
    albumArt: { url: '/c.webp', alt: '' },
  },
]

beforeEach(() => {
  FakeImage.instances = []
  FakeImage.cached = false
  vi.stubGlobal('Image', FakeImage)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('useAlbumArtPreload', () => {
  it('requests no covers while disabled', () => {
    renderHook(() => useAlbumArtPreload(songs, false))

    expect(FakeImage.instances).toHaveLength(0)
  })

  it('requests every cover once enabled, skipping songs without one', () => {
    const { rerender } = renderHook(({ enabled }) => useAlbumArtPreload(songs, enabled), {
      initialProps: { enabled: false },
    })

    rerender({ enabled: true })

    expect(FakeImage.instances.map(img => img.src)).toEqual(['/a.webp', '/c.webp'])
  })
})

describe('whenImageReady', () => {
  it('calls back at once when the image is already cached', () => {
    FakeImage.cached = true
    const onReady = vi.fn()

    whenImageReady('/a.webp', 1000, onReady)

    expect(onReady).toHaveBeenCalledTimes(1)
  })

  it('waits for the image to load', () => {
    const onReady = vi.fn()

    whenImageReady('/a.webp', 1000, onReady)
    expect(onReady).not.toHaveBeenCalled()
    FakeImage.instances[0].onload?.()

    expect(onReady).toHaveBeenCalledTimes(1)
  })

  it('calls back when the image fails, so the plain jacket can be used', () => {
    const onReady = vi.fn()

    whenImageReady('/a.webp', 1000, onReady)
    FakeImage.instances[0].onerror?.()

    expect(onReady).toHaveBeenCalledTimes(1)
  })

  it('gives up waiting after the timeout, and calls back only once', () => {
    vi.useFakeTimers()
    const onReady = vi.fn()

    whenImageReady('/a.webp', 1000, onReady)
    vi.advanceTimersByTime(1000)
    FakeImage.instances[0].onload?.()

    expect(onReady).toHaveBeenCalledTimes(1)
  })

  it('never calls back once cancelled', () => {
    vi.useFakeTimers()
    const onReady = vi.fn()

    const cancel = whenImageReady('/a.webp', 1000, onReady)
    cancel()
    FakeImage.instances[0].onload?.()
    vi.advanceTimersByTime(1000)

    expect(onReady).not.toHaveBeenCalled()
  })
})
