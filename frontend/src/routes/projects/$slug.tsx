import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router'

// Loaded on demand; index.html preloads the file when the visitor lands here
// (see src/config/routePreload.ts).
export const Route = createFileRoute('/projects/$slug')({
  component: lazyRouteComponent(() => import('../../pages/SoftwareProjectDetailPage')),
})
