import { useEffect, useState } from 'react'

// Any of these means a person (or something driving a real browser) is using
// the page. All are passive, so listening costs nothing while scrolling.
const INTERACTION_EVENTS = [
  'pointerdown',
  'pointermove',
  'keydown',
  'scroll',
  'touchstart',
] as const

/**
 * False until the visitor first moves a pointer, touches, scrolls or presses a
 * key, then true for the rest of the mount. Used to keep heavy third-party
 * scripts out of the initial page load.
 */
export const useFirstInteraction = (): boolean => {
  const [hasInteracted, setHasInteracted] = useState(false)

  useEffect(() => {
    if (hasInteracted) return
    const options = { passive: true, capture: true }
    const onInteraction = () => setHasInteracted(true)
    INTERACTION_EVENTS.forEach(name => window.addEventListener(name, onInteraction, options))
    return () => {
      INTERACTION_EVENTS.forEach(name => window.removeEventListener(name, onInteraction, options))
    }
  }, [hasInteracted])

  return hasInteracted
}
