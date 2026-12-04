// import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { createRouter, RouterProvider } from '@tanstack/react-router'
import { QueryClientProvider } from '@tanstack/react-query'
import { routeTree } from './routeTree.gen'
import { queryClient } from './lib/queryClient'
import ReCaptchaGate from './components/ReCaptchaGate'
import NotFoundPage from './pages/NotFoundPage'
import PagePending from './components/ui/PagePending'

const router = createRouter({
  routeTree,
  // Each page's code is a separate file. Fetch it when a link is hovered,
  // focused or touched, so it has usually arrived by the time of the click.
  defaultPreload: 'intent',
  // While a page's code is still arriving, show a spinner in the page area
  // instead of an empty frame: straight away on a landing, and after 300 ms
  // on a click (until then the current page stays up). No minimum time: the
  // spinner goes as soon as the page is ready.
  defaultPendingComponent: PagePending,
  defaultPendingMs: 300,
  defaultPendingMinMs: 0,
  // A new page starts at the top; Back and Forward return to where the
  // visitor was. Without this the browser keeps the old scroll position
  // whenever the next page is tall enough, which it is now that a detail
  // page renders at once.
  scrollRestoration: true,
  // Unknown URLs render inside the root layout, under the nav bar.
  defaultNotFoundComponent: NotFoundPage,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ReCaptchaGate cacheDuration={5}>
        <RouterProvider router={router} />
        {/* Show React Query devtools in development */}
        {/*{import.meta.env.DEV && <ReactQueryDevtools initialIsOpen={false} />}*/}
      </ReCaptchaGate>
    </QueryClientProvider>
  )
}

export default App
