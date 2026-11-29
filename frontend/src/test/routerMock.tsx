import type { ReactNode } from 'react'
import { vi } from 'vitest'

/**
 * Stand-in for @tanstack/react-router in page tests. Use it with:
 *
 *   vi.mock('@tanstack/react-router', () => import('../test/routerMock'))
 *
 * `Link` renders a plain anchor with route params resolved into the href, and
 * `useParams` is a mock a test can point at the route params it needs.
 */

// Test helper, never hot-reloaded, so mixing a mock with a component is fine.
// eslint-disable-next-line react-refresh/only-export-components
export const useParams = vi.fn<() => Record<string, string>>(() => ({}))

export const Link = ({
  to,
  params,
  children,
  className,
}: {
  to: string
  params?: Record<string, string>
  search?: Record<string, string>
  children: ReactNode
  className?: string
}) => {
  let href = to
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      href = href.replace(`$${key}`, value)
    })
  }
  return (
    <a href={href} className={className}>
      {children}
    </a>
  )
}
