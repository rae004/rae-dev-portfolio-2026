import { lazy, Suspense } from 'react'
import { Outlet } from '@tanstack/react-router'
import Navigation from './Navigation'
import { usePageViewTracking } from '../hooks/usePageViewTracking'

// Dev-only, lazy-loaded: in production builds `import.meta.env.DEV` is a
// compile-time `false`, so the devtools module is never imported and its
// code is dropped from the bundle (it previously shipped to prod and
// rendered its badge on the live site).
const TanStackRouterDevtools = import.meta.env.DEV
  ? lazy(() =>
      import('@tanstack/router-devtools').then(m => ({ default: m.TanStackRouterDevtools }))
    )
  : () => null

export const RootComponent = () => {
  // Google Analytics page views (production only): one per page shown.
  usePageViewTracking()

  return (
    <div className='min-h-screen'>
      <a
        href='#main'
        onClick={event => {
          // Focus <main> directly: a hash link alone is unreliable with a
          // client-side router, and would change the URL.
          event.preventDefault()
          document.getElementById('main')?.focus()
        }}
        className='sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100] focus:rounded focus:bg-primary focus:px-4 focus:py-2 focus:font-semibold focus:text-primary-content'
      >
        Skip to content
      </a>
      <Navigation />
      <main id='main' tabIndex={-1} className='focus:outline-none'>
        <Outlet />
      </main>
      <Suspense fallback={null}>
        <TanStackRouterDevtools />
      </Suspense>
    </div>
  )
}
