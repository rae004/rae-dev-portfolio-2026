import { useEffect } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { trackPageView } from '../utils/analytics'

/**
 * Sends a Google Analytics page view each time the router finishes loading a
 * different page. Called once, from the root layout.
 *
 * It follows the resolved location, not the pending one, so a page is counted
 * when it is shown. The effect runs after the page's own effects, so the page
 * title set by useDocumentTitle is the one that is sent. Only the path counts:
 * a change of query string or hash alone is not a new page view.
 */
export function usePageViewTracking(): void {
  const pathname = useRouterState({ select: state => state.resolvedLocation?.pathname })

  useEffect(() => {
    if (pathname === undefined) return
    trackPageView(pathname)
  }, [pathname])
}
