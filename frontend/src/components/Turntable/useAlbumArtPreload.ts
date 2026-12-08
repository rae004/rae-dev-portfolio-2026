import { useEffect } from 'react'
import type { Song } from './songs'

// Warms the browser cache with every song's cover, so a delivery never flies
// in a half-loaded jacket. Eight WebP covers is a few hundred KB, so it waits
// for `enabled` (the visitor's first use of the turntable) rather than
// charging every Home page visit. The Image objects are kept referenced for
// the effect's lifetime so a GC pass can't cancel an in-flight fetch.
export const useAlbumArtPreload = (songs: Song[], enabled: boolean) => {
  useEffect(() => {
    if (!enabled || typeof Image === 'undefined') return
    const images = songs.flatMap(song => {
      if (!song.albumArt) return []
      const img = new Image()
      img.decoding = 'async'
      img.src = song.albumArt.url
      return [img]
    })
    return () => {
      images.forEach(img => {
        img.src = ''
      })
    }
  }, [songs, enabled])
}

/**
 * Calls `onReady` once the image at `url` is in the browser cache, has failed,
 * or `timeoutMs` has passed, whichever is first. Synchronous when the image
 * is already cached. Returns a cancel function.
 */
export const whenImageReady = (
  url: string,
  timeoutMs: number,
  onReady: () => void
): (() => void) => {
  if (typeof Image === 'undefined') {
    onReady()
    return () => {}
  }
  const img = new Image()
  img.src = url
  if (img.complete) {
    onReady()
    return () => {}
  }
  let settled = false
  const settle = () => {
    if (settled) return
    settled = true
    clearTimeout(timer)
    onReady()
  }
  const timer = setTimeout(settle, timeoutMs)
  img.onload = settle
  img.onerror = settle
  return () => {
    settled = true
    clearTimeout(timer)
  }
}
