// import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { createRouter, RouterProvider } from '@tanstack/react-router'
import { QueryClientProvider } from '@tanstack/react-query'
import { routeTree } from './routeTree.gen'
import { queryClient } from './lib/queryClient'
import ReCaptchaGate from './components/ReCaptchaGate'
import NotFoundPage from './pages/NotFoundPage'

const router = createRouter({
  routeTree,
  // Each page's code is a separate file. Fetch it when a link is hovered,
  // focused or touched, so it has usually arrived by the time of the click.
  defaultPreload: 'intent',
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
