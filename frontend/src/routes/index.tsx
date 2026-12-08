import { createFileRoute, lazyRouteComponent } from '@tanstack/react-router'

// Loaded on demand: the turntable and its animation library are a large part
// of the app's JavaScript and only this page uses them. index.html preloads
// the file when the visitor lands here (see src/config/routePreload.ts).
export const Route = createFileRoute('/')({
  component: lazyRouteComponent(() => import('../pages/HomePage')),
})
