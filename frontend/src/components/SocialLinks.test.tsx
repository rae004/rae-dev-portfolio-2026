import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { SocialLink, SocialLinksResponse } from '../types/wordpress'

const useSocialLinksMock = vi.fn()
vi.mock('../hooks/useWordPress', () => ({
  useSocialLinks: (...args: unknown[]) => useSocialLinksMock(...args),
}))

import SocialLinks from './SocialLinks'

const makeLink = (overrides: Partial<SocialLink> = {}): SocialLink => ({
  id: 'link-1',
  label: 'LinkedIn',
  url: 'https://www.linkedin.com/in/example',
  platform: 'linkedin',
  order: 0,
  enabled: true,
  ...overrides,
})

const makeResponse = (
  links: SocialLink[],
  overrides: Partial<SocialLinksResponse> = {}
): SocialLinksResponse => ({
  social_links: links,
  total: links.length,
  max_allowed: 9,
  enabled_only: true,
  limit_applied: 6,
  ...overrides,
})

const mockQuery = (state: {
  data?: SocialLinksResponse
  isLoading?: boolean
  error?: Error | null
  refetch?: () => void
}) => {
  useSocialLinksMock.mockReturnValue({
    data: undefined,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    ...state,
  })
}

describe('SocialLinks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('requests enabled links capped at maxDisplay by default', () => {
    mockQuery({ data: makeResponse([]) })

    render(<SocialLinks />)

    expect(useSocialLinksMock).toHaveBeenCalledWith({ enabled_only: true, limit: 6 })
  })

  it('forwards custom enabledOnly and maxDisplay to the query', () => {
    mockQuery({ data: makeResponse([]) })

    render(<SocialLinks enabledOnly={false} maxDisplay={9} />)

    expect(useSocialLinksMock).toHaveBeenCalledWith({ enabled_only: false, limit: 9 })
  })

  it('shows a skeleton while loading and does not report empty yet', () => {
    mockQuery({ isLoading: true })
    const onEmpty = vi.fn()

    const { container } = render(<SocialLinks onEmpty={onEmpty} />)

    expect(container.querySelectorAll('.animate-pulse')).toHaveLength(3)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(onEmpty).not.toHaveBeenCalled()
  })

  it('shows an error with a retry button that refetches', () => {
    const refetch = vi.fn()
    mockQuery({ error: new Error('nope'), refetch })

    render(<SocialLinks />)

    expect(screen.getByText(/unable to load social links/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('shows the empty message and tells the parent there are no links', () => {
    mockQuery({ data: makeResponse([]) })
    const onEmpty = vi.fn()

    render(<SocialLinks onEmpty={onEmpty} />)

    expect(screen.getByText(/no social links configured/i)).toBeInTheDocument()
    expect(onEmpty).toHaveBeenCalledWith(true)
  })

  it('renders each link as a safe external link and reports non-empty', () => {
    mockQuery({
      data: makeResponse([
        makeLink(),
        makeLink({
          id: 'link-2',
          label: 'GitHub',
          url: 'https://github.com/example',
          platform: 'github',
        }),
      ]),
    })
    const onEmpty = vi.fn()

    render(<SocialLinks onEmpty={onEmpty} />)

    const linkedin = screen.getByRole('link', { name: 'Visit LinkedIn' })
    expect(linkedin).toHaveAttribute('href', 'https://www.linkedin.com/in/example')
    expect(linkedin).toHaveAttribute('target', '_blank')
    expect(linkedin).toHaveAttribute('rel', 'noopener noreferrer')
    expect(linkedin).toHaveTextContent('LinkedIn')

    expect(screen.getByRole('link', { name: 'Visit GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/example'
    )
    expect(onEmpty).toHaveBeenCalledWith(false)
  })

  it.each([
    ['linkedin', 'text-blue-600'],
    ['github', 'text-gray-800'],
    ['twitter', 'text-blue-500'],
    ['facebook', 'text-blue-600'],
    ['instagram', 'text-pink-500'],
    ['youtube', 'text-red-600'],
    ['email', 'text-green-600'],
    ['generic', 'text-primary'],
  ])('renders a decorative %s icon with its brand colour', (platform, colourClass) => {
    mockQuery({ data: makeResponse([makeLink({ platform, label: platform })]) })

    const { container } = render(<SocialLinks />)

    const icon = container.querySelector('svg')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
    expect(icon?.parentElement).toHaveClass(colourClass)
  })

  it('falls back to the generic icon styling for a platform it does not know', () => {
    mockQuery({ data: makeResponse([makeLink({ platform: 'mastodon', label: 'Mastodon' })]) })

    const { container } = render(<SocialLinks />)

    expect(container.querySelector('svg')?.parentElement).toHaveClass('text-primary')
    expect(screen.getByRole('link', { name: 'Visit Mastodon' })).toBeInTheDocument()
  })

  it('shows the platform name instead of the label when showLabels is false', () => {
    mockQuery({ data: makeResponse([makeLink({ label: 'My Profile' })]) })

    render(<SocialLinks showLabels={false} />)

    const link = screen.getByRole('link', { name: 'Visit My Profile' })
    expect(link).toHaveTextContent('linkedin')
  })

  it('calls onLinkClick with the clicked link', () => {
    const link = makeLink()
    mockQuery({ data: makeResponse([link]) })
    const onLinkClick = vi.fn()

    render(<SocialLinks onLinkClick={onLinkClick} />)
    fireEvent.click(screen.getByRole('link', { name: 'Visit LinkedIn' }))

    expect(onLinkClick).toHaveBeenCalledWith(link)
  })

  it('notes when WordPress has more links than are displayed', () => {
    mockQuery({ data: makeResponse([makeLink()], { total: 3 }) })

    render(<SocialLinks />)

    expect(screen.getByText('Showing 1 of 3 links')).toBeInTheDocument()
  })

  it('omits the truncation note when every link is shown', () => {
    mockQuery({ data: makeResponse([makeLink()]) })

    render(<SocialLinks />)

    expect(screen.queryByText(/showing \d+ of/i)).not.toBeInTheDocument()
  })

  it('applies the className passed by the parent', () => {
    mockQuery({ data: makeResponse([makeLink()]) })

    const { container } = render(<SocialLinks className='my-social' />)

    expect(container.firstElementChild).toHaveClass('my-social')
  })
})
