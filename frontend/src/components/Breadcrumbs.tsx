import React, { useEffect } from 'react'
import { Link } from '@tanstack/react-router'

/** Section pages a crumb can link to. */
export type BreadcrumbPath = '/' | '/resume' | '/projects' | '/media' | '/photos'

export interface BreadcrumbItem {
  label: string
  /** Where the crumb links. Leave out on the last crumb (the current page). */
  to?: BreadcrumbPath
}

interface BreadcrumbsProps {
  /** The trail after Home. Home is added here so no page can forget it. */
  items: BreadcrumbItem[]
}

const JSON_LD_ATTRIBUTE = 'data-breadcrumbs'

/**
 * Adds a schema.org BreadcrumbList to the head while the trail is mounted, and
 * removes it again on unmount. Linked crumbs get absolute URLs; the last crumb
 * (the current page) has no `item`, which the format allows.
 */
function useBreadcrumbStructuredData(trail: BreadcrumbItem[]): void {
  const key = JSON.stringify(trail)
  useEffect(() => {
    const crumbs = JSON.parse(key) as BreadcrumbItem[]
    const script = document.createElement('script')
    script.type = 'application/ld+json'
    script.setAttribute(JSON_LD_ATTRIBUTE, '')
    script.text = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((crumb, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: crumb.label,
        ...(crumb.to ? { item: `${window.location.origin}${crumb.to}` } : {}),
      })),
    })
    document.head.appendChild(script)
    return () => {
      script.remove()
    }
  }, [key])
}

/**
 * The breadcrumb trail shown at the top of every list and detail page:
 * Home › Section › Item. Place it inside the page's width wrapper, above the
 * page heading.
 */
const Breadcrumbs: React.FC<BreadcrumbsProps> = ({ items }) => {
  const trail: BreadcrumbItem[] = [{ label: 'Home', to: '/' }, ...items]
  useBreadcrumbStructuredData(trail)

  return (
    <nav aria-label='Breadcrumb' className='breadcrumbs text-sm mb-6'>
      <ul>
        {trail.map((crumb, index) => {
          const isLast = index === trail.length - 1
          return (
            <li key={`${index}-${crumb.label}`}>
              {crumb.to && !isLast ? (
                <Link to={crumb.to}>{crumb.label}</Link>
              ) : (
                <span aria-current={isLast ? 'page' : undefined} className='font-semibold'>
                  {crumb.label}
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

export default Breadcrumbs
