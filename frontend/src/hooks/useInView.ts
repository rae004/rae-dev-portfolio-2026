import { useEffect, useState } from 'react'

interface UseInViewOptions {
  /** Grow the viewport by this margin, e.g. "200px" to trigger early. */
  rootMargin?: string
}

/**
 * Report when an element has scrolled into view, once.
 *
 * Returns a ref callback to attach to the element and whether it has been
 * seen. It never goes back to false: this is for one-off reveals.
 *
 * Where IntersectionObserver is not available the element counts as seen
 * straight away, so content is never left hidden waiting for a signal that
 * cannot come.
 */
export function useInView<T extends Element>({ rootMargin = '0px' }: UseInViewOptions = {}) {
  const supported = typeof IntersectionObserver !== 'undefined'
  const [node, setNode] = useState<T | null>(null)
  const [seen, setSeen] = useState(!supported)

  useEffect(() => {
    if (!node || !supported || seen) return

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          setSeen(true)
          observer.disconnect()
        }
      },
      { rootMargin }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [node, rootMargin, seen, supported])

  return [setNode, seen] as const
}
