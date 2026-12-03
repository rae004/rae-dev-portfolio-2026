import { QueryClient } from '@tanstack/react-query'
import { WordPressAPIError } from '../services/wordpress'

// Create a client instance
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // 5 minutes cache time
      staleTime: 5 * 60 * 1000,
      // Keep data in cache for 10 minutes after last use
      gcTime: 10 * 60 * 1000,
      // Retry failed requests 3 times, except a 404: asking again cannot make
      // a missing item appear, and the visitor would wait ~7s on a spinner.
      retry: (failureCount, error) =>
        !(error instanceof WordPressAPIError && error.status === 404) && failureCount < 3,
      // Retry delay with exponential backoff
      retryDelay: attemptIndex => Math.min(1000 * 2 ** attemptIndex, 30000),
    },
  },
})
