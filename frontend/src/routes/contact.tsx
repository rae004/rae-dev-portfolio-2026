import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router'

// Loaded on demand: only this page uses the form library. index.html preloads
// the file when the visitor lands here (see src/config/routePreload.ts).
export const Route = createFileRoute('/contact')({
  component: lazyRouteComponent(() => import('../pages/ContactPage')),
})
