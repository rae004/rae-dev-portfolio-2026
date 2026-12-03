import { describe, it, expect } from 'vitest'
import { queryClient } from './queryClient'
import { WordPressAPIError } from '../services/wordpress'

describe('queryClient retry', () => {
  const retry = queryClient.getDefaultOptions().queries?.retry as (
    failureCount: number,
    error: Error
  ) => boolean

  it('does not retry a 404', () => {
    expect(retry(0, new WordPressAPIError('Not found', 'rest_post_invalid_id', 404))).toBe(false)
  })

  it('retries other failures up to three times', () => {
    const error = new WordPressAPIError('Boom', 'http_error', 500)
    expect(retry(0, error)).toBe(true)
    expect(retry(2, error)).toBe(true)
    expect(retry(3, error)).toBe(false)
  })
})
