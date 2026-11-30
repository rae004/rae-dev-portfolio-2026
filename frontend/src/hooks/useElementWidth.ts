import { useLayoutEffect, useState } from 'react'

/**
 * Track an element's content width in pixels.
 *
 * Returns a ref callback to attach to the element and its current width,
 * which is 0 until the element is in the page. Measured before paint, so a
 * layout that depends on it does not flash at the wrong size.
 */
export function useElementWidth<T extends HTMLElement>() {
  const [node, setNode] = useState<T | null>(null)
  const [width, setWidth] = useState(0)

  useLayoutEffect(() => {
    if (!node) return

    const measure = () => setWidth(node.clientWidth)
    measure()

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }

    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [node])

  return [setNode, width] as const
}
