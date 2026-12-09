import type { MediaFilterState } from './mediaProjectUtils'

// The /media filters as they appear in the URL:
//   /media?q=dixon&artist=Anthony+Hamilton&genre=Rock&label=Atlantic&studio=...
// Only filters that are set appear, so an unfiltered list is plain /media.
// Kept apart from mediaProjectUtils so the route file (in the main bundle)
// does not pull in the list page's filtering code.
export interface MediaSearchParams {
  q?: string
  artist?: string
  genre?: string
  label?: string
  studio?: string
}

const PARAM_TO_FILTER = {
  q: 'search',
  artist: 'artist',
  genre: 'genre',
  label: 'recordLabel',
  studio: 'studio',
} as const satisfies Record<keyof MediaSearchParams, keyof MediaFilterState>

const PARAMS = Object.keys(PARAM_TO_FILTER) as (keyof MediaSearchParams)[]

// The router parses "?q=2009" as a number and "?q=true" as a boolean, so
// every value is turned back into text. Anything else is not a filter.
const toText = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value).trim()
    : ''

// URL search -> filter state. Unknown parameters are ignored.
export function parseMediaSearch(search: Record<string, unknown>): MediaFilterState {
  const filters: MediaFilterState = {
    search: '',
    artist: '',
    genre: '',
    recordLabel: '',
    studio: '',
  }
  PARAMS.forEach(param => {
    filters[PARAM_TO_FILTER[param]] = toText(search[param])
  })
  return filters
}

// Filter state -> URL search. Empty filters are left out.
export function toMediaSearch(filters: MediaFilterState): MediaSearchParams {
  const search: MediaSearchParams = {}
  PARAMS.forEach(param => {
    const value = filters[PARAM_TO_FILTER[param]].trim()
    if (value) search[param] = value
  })
  return search
}

// True when two filter states produce the same URL.
export function sameMediaSearch(a: MediaFilterState, b: MediaFilterState): boolean {
  return JSON.stringify(toMediaSearch(a)) === JSON.stringify(toMediaSearch(b))
}
