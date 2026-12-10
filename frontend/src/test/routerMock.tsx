import type { ReactNode } from 'react'
import { vi } from 'vitest'

/**
 * Stand-in for @tanstack/react-router in page tests. Use it with:
 *
 *   vi.mock('@tanstack/react-router', () => import('../test/routerMock'))
 *
 * `Link` renders a plain anchor with route params resolved into the href.
 * `useParams` and `useSearch` are mocks a test can point at the route params
 * and URL search it needs; `navigate` records where a page navigated to.
 */

// Test helper, never hot-reloaded, so mixing a mock with a component is fine.
// eslint-disable-next-line react-refresh/only-export-components
export const useParams = vi.fn<() => Record<string, string>>(() => ({}))

// The URL's search parameters, as the route would hand them to the page.
// eslint-disable-next-line react-refresh/only-export-components
export const useSearch = vi.fn<() => Record<string, unknown>>(() => ({}))

// `navigate` is one stable mock, so a test can assert what a page navigated to.
// eslint-disable-next-line react-refresh/only-export-components
export const navigate = vi.fn()
// eslint-disable-next-line react-refresh/only-export-components
export const useNavigate = vi.fn(() => navigate)

export const Link = ({
  to,
  params,
  children,
  className,
  title,
  'aria-label': ariaLabel,
}: {
  to: string
  params?: Record<string, string>
  search?: Record<string, string>
  children: ReactNode
  className?: string
  title?: string
  'aria-label'?: string
}) => {
  let href = to
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      href = href.replace(`$${key}`, value)
    })
  }
  return (
    <a href={href} className={className} title={title} aria-label={ariaLabel}>
      {children}
    </a>
  )
}
