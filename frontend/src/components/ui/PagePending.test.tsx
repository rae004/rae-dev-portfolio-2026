import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import PagePending from './PagePending'

describe('PagePending', () => {
  it('shows a spinner and tells assistive tech the page is loading', () => {
    const { container } = render(<PagePending />)

    expect(screen.getByRole('status')).toHaveTextContent('Loading page')
    expect(container.querySelector('.loading-spinner')).toBeInTheDocument()
  })
})
