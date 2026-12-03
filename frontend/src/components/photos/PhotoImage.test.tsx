import { describe, it, expect, afterEach, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import PhotoImage from './PhotoImage'
import { makePhoto } from '../../test/fixtures'

describe('PhotoImage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('offers every rendition and says how wide it is displayed', () => {
    render(<PhotoImage photo={makePhoto(1)} alt='A photo' sizes='320px' />)

    const img = screen.getByRole('img', { name: 'A photo' })
    expect(img).toHaveAttribute(
      'srcset',
      'https://cdn.test/photo-1-768.jpg 768w, https://cdn.test/photo-1-1536.jpg 1536w, https://cdn.test/photo-1-2560.jpg 2560w'
    )
    expect(img).toHaveAttribute('sizes', '320px')
    expect(img).toHaveAttribute('src', 'https://cdn.test/photo-1-2560.jpg')
  })

  it('reserves its space with intrinsic dimensions so the page does not shift', () => {
    render(<PhotoImage photo={makePhoto(1)} alt='A photo' sizes='320px' />)

    const img = screen.getByRole('img')
    expect(img).toHaveAttribute('width', '2560')
    expect(img).toHaveAttribute('height', '1707')
  })

  it('fetches ahead of other images, and eagerly, only when marked as the priority image', () => {
    const { rerender } = render(<PhotoImage photo={makePhoto(1)} alt='A photo' sizes='1px' />)
    expect(screen.getByRole('img')).not.toHaveAttribute('fetchpriority')

    rerender(<PhotoImage photo={makePhoto(1)} alt='A photo' sizes='1px' priority />)
    expect(screen.getByRole('img')).toHaveAttribute('fetchpriority', 'high')
    expect(screen.getByRole('img')).toHaveAttribute('loading', 'eager')
  })

  it('loads lazily by default and eagerly when asked', () => {
    const { rerender } = render(<PhotoImage photo={makePhoto(1)} alt='A photo' sizes='1px' />)
    expect(screen.getByRole('img')).toHaveAttribute('loading', 'lazy')
    expect(screen.getByRole('img')).toHaveAttribute('decoding', 'async')

    rerender(<PhotoImage photo={makePhoto(1)} alt='A photo' sizes='1px' eager />)
    expect(screen.getByRole('img')).toHaveAttribute('loading', 'eager')
  })

  it('omits srcset when the photo lists no renditions', () => {
    render(<PhotoImage photo={makePhoto(1, { sizes: [] })} alt='A photo' sizes='1px' />)

    expect(screen.getByRole('img')).not.toHaveAttribute('srcset')
  })

  it('fades in once loaded', () => {
    render(<PhotoImage photo={makePhoto(1)} alt='A photo' sizes='1px' />)
    const img = screen.getByRole('img')
    expect(img).toHaveAttribute('data-loaded', 'false')
    expect(img.className).toContain('motion-safe:opacity-0')

    fireEvent.load(img)

    expect(img).toHaveAttribute('data-loaded', 'true')
    expect(img.className).not.toContain('opacity-0')
  })

  it('shows itself if loading fails, so the alt text is not hidden', () => {
    render(<PhotoImage photo={makePhoto(1)} alt='A photo' sizes='1px' />)
    const img = screen.getByRole('img')

    fireEvent.error(img)

    expect(img).toHaveAttribute('data-loaded', 'true')
  })

  it('is visible straight away when the browser already has it cached', () => {
    // A cached image is complete before React can attach onLoad.
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true)
    vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(2560)

    render(<PhotoImage photo={makePhoto(1)} alt='A photo' sizes='1px' />)

    expect(screen.getByRole('img')).toHaveAttribute('data-loaded', 'true')
  })

  it('only ever hides itself behind motion-safe, never for reduced motion', () => {
    render(<PhotoImage photo={makePhoto(1)} alt='A photo' sizes='1px' />)

    const hiding = screen
      .getByRole('img')
      .className.split(/\s+/)
      .filter(name => name.includes('opacity-0'))
    expect(hiding).toEqual(['motion-safe:opacity-0'])
  })

  it('passes through alt text and class names, including an empty decorative alt', () => {
    const { container } = render(
      <PhotoImage photo={makePhoto(1)} alt='' sizes='1px' className='object-cover' />
    )

    const img = container.querySelector('img') as HTMLImageElement
    expect(img).toHaveAttribute('alt', '')
    expect(img).toHaveClass('object-cover')
  })
})
