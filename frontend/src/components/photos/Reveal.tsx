import React from 'react'
import { useInView } from '../../hooks/useInView'

interface RevealProps {
  children: React.ReactNode
  className?: string
}

/**
 * Fade and rise its children in the first time they scroll into view.
 *
 * Every motion class is behind Tailwind's `motion-safe:` variant, so for a
 * visitor who prefers reduced motion the content is simply there: no hidden
 * starting state, no transition. The reveal runs once and does not replay
 * when the visitor scrolls back.
 */
const Reveal: React.FC<RevealProps> = ({ children, className = '' }) => {
  // Trigger a little before the element reaches the viewport, so it is
  // already settling as it arrives rather than popping in at the edge.
  const [ref, seen] = useInView<HTMLDivElement>({ rootMargin: '0px 0px 80px 0px' })

  return (
    <div
      ref={ref}
      data-revealed={seen}
      className={`motion-safe:transition motion-safe:duration-700 motion-safe:ease-out ${
        seen ? '' : 'motion-safe:opacity-0 motion-safe:translate-y-4'
      } ${className}`}
    >
      {children}
    </div>
  )
}

export default Reveal
