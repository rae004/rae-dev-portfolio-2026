// Links to the detail pages of resume, software and media items.
//
// A detail page is addressed by the item's WordPress slug
// (`/media/bummer-summer-flashlights`). Spread the result into a router
// <Link>: `<Link {...mediaLink(project)}>`. Every link to a detail page is
// built here, so the URL shape lives in one place.
//
// Old URLs keep working. The API accepts a numeric ID (`/media/169`, the form
// used before slugs) and a slug the item used to have (WordPress remembers
// them when a slug is changed); the page loads the item and replaces the URL
// with the current one (see `needsSlugRedirect`). Process for changing a
// slug: documentation/wordpress.md -> "Changing a detail page URL".

interface HasSlug {
  slug: string
}

export const resumeLink = (item: HasSlug) =>
  ({ to: '/resume/$slug', params: { slug: item.slug } }) as const

export const softwareLink = (item: HasSlug) =>
  ({ to: '/projects/$slug', params: { slug: item.slug } }) as const

export const mediaLink = (item: HasSlug) =>
  ({ to: '/media/$slug', params: { slug: item.slug } }) as const

/**
 * True when the item is loaded and the URL segment is not its current slug (a
 * numeric ID, or a slug it used to have), so the URL should be replaced by
 * the current one.
 */
export const needsSlugRedirect = (segment: string, item: HasSlug | undefined): boolean =>
  !!item?.slug && item.slug !== segment
