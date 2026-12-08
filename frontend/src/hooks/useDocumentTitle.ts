import { useEffect } from 'react'

export const SITE_TITLE = 'Rae Dev Portfolio'

/**
 * Sets document.title to "<title> | Rae Dev Portfolio" while the calling page
 * is mounted. With no title (home page, or a detail page still loading) the
 * title is just the site name. The site name is restored on unmount, so a page
 * that sets nothing never inherits the previous page's title.
 */
export function useDocumentTitle(title?: string): void {
  useEffect(() => {
    document.title = title ? `${title} | ${SITE_TITLE}` : SITE_TITLE
    return () => {
      document.title = SITE_TITLE
    }
  }, [title])
}
