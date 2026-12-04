import { useEffect } from 'react'

/**
 * Adds `<meta name="robots" content="noindex">` to the head while the calling
 * page is mounted (and `active` is true), so search engines that run
 * JavaScript drop pages that show "not found". A tag that was already in the
 * document is left alone, and only a tag this hook added is removed.
 */
export function useNoIndex(active = true): void {
  useEffect(() => {
    if (!active) return
    if (document.head.querySelector('meta[name="robots"]')) return
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex'
    document.head.appendChild(meta)
    return () => {
      meta.remove()
    }
  }, [active])
}
