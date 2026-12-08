import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

// Mock TanStack Router's Link (same pattern as other component tests).
vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}))

// SocialLinks hits the WP API in real life — short-circuit it for this test.
vi.mock('../components/SocialLinks', () => ({
  default: () => <div data-testid='social-links-stub' />,
}))

// Mock the reCAPTCHA hook so we can control token issuance per test.
const getTokenMock = vi.fn<() => Promise<string | null>>()
vi.mock('../hooks/useReCaptchaForm', () => ({
  useReCaptchaForm: () => ({ getToken: getTokenMock }),
}))

// Pin the env config so the page sees a known contactApiUrl.
vi.mock('../config/environment', () => ({
  config: {
    name: 'local',
    wpApiBase: 'http://localhost:8080',
    contactApiUrl: 'https://api.test/contact',
    recaptcha: { enabled: true, threshold: 0.1, badgePosition: 'bottomright' },
    isLocal: true,
    isDevelopment: false,
    isProduction: false,
  },
}))

import ContactPage from './ContactPage'

const fillAndSubmit = async () => {
  fireEvent.input(screen.getByPlaceholderText(/your name/i), {
    target: { value: 'Jane Tester' },
  })
  fireEvent.input(screen.getByPlaceholderText(/your.email@example.com/i), {
    target: { value: 'jane@example.com' },
  })
  fireEvent.input(screen.getByPlaceholderText(/^subject$/i), {
    target: { value: 'Hello there' },
  })
  fireEvent.input(screen.getByPlaceholderText(/your message/i), {
    target: { value: 'This is a test message body.' },
  })

  fireEvent.click(screen.getByRole('button', { name: /send message/i }))
}

describe('ContactPage submit flow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', vi.fn())
  })

  it('posts to the contact API and shows success when the Lambda returns 200', async () => {
    getTokenMock.mockResolvedValue('valid-token')
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 })
    )

    render(<ContactPage />)
    await fillAndSubmit()

    await waitFor(() => {
      expect(screen.getByText(/message sent successfully/i)).toBeInTheDocument()
    })

    expect(globalThis.fetch).toHaveBeenCalledWith(
      'https://api.test/contact',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"recaptchaToken":"valid-token"'),
      })
    )
  })

  it('keeps the button full size with a spinner and label, and ignores a second submit, while sending', async () => {
    let issueToken: (token: string) => void = () => {}
    getTokenMock.mockReturnValue(
      new Promise<string | null>(resolve => {
        issueToken = resolve
      })
    )
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { status: 200 })
    )

    render(<ContactPage />)
    await fillAndSubmit()

    const button = await screen.findByRole('button', { name: /sending/i })
    // The spinner sits inside the button; DaisyUI v4's `loading` class on the
    // button itself would shrink the whole button to a 1.5rem spinner.
    expect(button).not.toHaveClass('loading')
    expect(button.querySelector('.loading.loading-spinner')).toBeInTheDocument()
    // Not natively disabled (that fades the button), but announced as busy.
    expect(button).toBeEnabled()
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveAttribute('aria-busy', 'true')

    // Clicking again, or pressing Enter in a field, must not send twice.
    fireEvent.click(button)
    fireEvent.submit(button.closest('form') as HTMLFormElement)
    await waitFor(() => expect(getTokenMock).toHaveBeenCalledTimes(1))

    issueToken('valid-token')

    await waitFor(() => {
      expect(screen.getByText(/message sent successfully/i)).toBeInTheDocument()
    })
    expect(getTokenMock).toHaveBeenCalledTimes(1)
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)

    const idleButton = screen.getByRole('button', { name: /send message/i })
    expect(idleButton).toHaveAttribute('aria-busy', 'false')
    expect(idleButton.querySelector('.loading')).not.toBeInTheDocument()
  })

  it('shows captcha_failed when getToken returns null', async () => {
    getTokenMock.mockResolvedValue(null)

    render(<ContactPage />)
    await fillAndSubmit()

    await waitFor(() => {
      expect(screen.getByText(/security verification failed/i)).toBeInTheDocument()
    })
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('shows captcha_failed when the Lambda returns 403', async () => {
    getTokenMock.mockResolvedValue('valid-token')
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(JSON.stringify({ error: 'reCAPTCHA verification failed' }), { status: 403 })
    )

    render(<ContactPage />)
    await fillAndSubmit()

    await waitFor(() => {
      expect(screen.getByText(/security verification failed/i)).toBeInTheDocument()
    })
  })

  it('shows generic error when the Lambda returns 5xx', async () => {
    getTokenMock.mockResolvedValue('valid-token')
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(JSON.stringify({ error: 'Internal error' }), { status: 500 })
    )

    render(<ContactPage />)
    await fillAndSubmit()

    await waitFor(() => {
      expect(screen.getByText(/failed to send message/i)).toBeInTheDocument()
    })
  })

  it('shows generic error when fetch itself rejects (network error)', async () => {
    getTokenMock.mockResolvedValue('valid-token')
    vi.mocked(globalThis.fetch).mockRejectedValue(new Error('network down'))

    render(<ContactPage />)
    await fillAndSubmit()

    await waitFor(() => {
      expect(screen.getByText(/failed to send message/i)).toBeInTheDocument()
    })
  })
})

describe('ContactPage accessibility', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', vi.fn())
  })

  it('links each label to its field and marks the fields required', () => {
    render(<ContactPage />)
    for (const label of [/^name/i, /^email/i, /^subject/i, /^message/i]) {
      expect(screen.getByLabelText(label)).toHaveAttribute('aria-required', 'true')
    }
    expect(screen.getByLabelText(/^name/i)).toHaveAttribute('id', 'name')
  })

  it('associates a validation error with its field and announces it', () => {
    render(<ContactPage />)
    const name = screen.getByLabelText(/^name/i)
    expect(name).not.toHaveAttribute('aria-invalid')
    expect(name).not.toHaveAttribute('aria-describedby')

    fireEvent.change(name, { target: { value: 'J' } })
    fireEvent.blur(name)

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(/at least 2 characters/i)
    expect(alert).toHaveAttribute('id', 'name-error')
    // Theme-proof text colour (plain text-error is too faint on light themes).
    expect(alert).toHaveClass('form-error-text')
    expect(alert).not.toHaveClass('text-error')
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(name).toHaveAttribute('aria-describedby', 'name-error')
  })

  it('moves focus to the first invalid field when submit fails validation', async () => {
    render(<ContactPage />)
    fireEvent.change(screen.getByLabelText(/^name/i), { target: { value: 'Jane Tester' } })
    fireEvent.click(screen.getByRole('button', { name: /send message/i }))

    await waitFor(() => {
      expect(screen.getByLabelText(/^email/i)).toHaveFocus()
    })
    expect(screen.getByLabelText(/^email/i)).toHaveAttribute('aria-invalid', 'true')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })
})
