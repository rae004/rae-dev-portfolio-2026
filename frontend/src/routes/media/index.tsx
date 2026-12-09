import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router'
import {
  parseMediaSearch,
  toMediaSearch,
  type MediaSearchParams,
} from '../../utils/mediaSearchParams'

// Loaded on demand; index.html preloads the file when the visitor lands here
// (see src/config/routePreload.ts).
export const Route = createFileRoute('/media/')({
  // The list's filters live in the URL, so a reload keeps them and a link can
  // be shared. Normalized here: text values only, empty ones left out.
  validateSearch: (search: Record<string, unknown>): MediaSearchParams =>
    toMediaSearch(parseMediaSearch(search)),
  component: lazyRouteComponent(() => import('../../pages/EnhancedMediaPage')),
})
