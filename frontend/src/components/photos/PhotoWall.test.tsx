import { describe, it, expect, beforeEach, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { makePhoto } from '../../test/fixtures'

// jsdom does no layout; give the wall a width to lay its rows out in.
const wallWidth = vi.hoisted(() => ({ current: 1000 }))
vi.mock('../../hooks/useElementWidth', () => ({
  useElementWidth: () => [() => {}, wallWidth.current] as const,
}))

import PhotoWall from './PhotoWall'

const landscape = (id: number, alt = `Photo ${id}`) =>
  makePhoto(id, { width: 3000, height: 2000, alt })
const portrait = (id: number, alt = `Photo ${id}`) =>
  makePhoto(id, { width: 2000, height: 3000, alt })

const photos = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(id =>
  id % 3 === 0 ? portrait(id) : landscape(id)
)

const px = (value: string) => parseFloat(value)

describe('PhotoWall', () => {
  beforeEach(() => {
    wallWidth.current = 1000
  })

  it('renders every photo once, in order, as a button', () => {
    render(<PhotoWall photos={photos} themeTitle='Travel' total={10} onOpen={() => {}} />)

    const names = screen.getAllByRole('button').map(button => button.querySelector('img')?.alt)
    expect(names).toEqual(photos.map(photo => photo.alt))
  })

  it('lays the photos out in rows that each span the wall', () => {
    render(<PhotoWall photos={photos} themeTitle='Travel' total={10} onOpen={() => {}} />)

    const rows = [...screen.getByTestId('photo-wall').children] as HTMLElement[]
    expect(rows.length).toBeGreaterThan(1)

    // Every row but the last fills the width: photo widths plus 8px gaps.
    rows.slice(0, -1).forEach(row => {
      const buttons = [...row.querySelectorAll('button')]
      const width =
        buttons.reduce((sum, button) => sum + px(button.style.width), 0) + 8 * (buttons.length - 1)
      expect(width).toBeCloseTo(1000, 1)
    })
  })

  it('sizes each photo at its own proportions', () => {
    render(<PhotoWall photos={photos} themeTitle='Travel' total={10} onOpen={() => {}} />)

    screen.getAllByRole('button').forEach((button, index) => {
      const ratio = px(button.style.width) / px(button.style.height)
      expect(ratio).toBeCloseTo(photos[index].width / photos[index].height, 3)
    })
  })

  it('tells the browser each photo is displayed at its laid-out width', () => {
    render(<PhotoWall photos={photos} themeTitle='Travel' total={10} onOpen={() => {}} />)

    screen.getAllByRole('button').forEach(button => {
      const img = button.querySelector('img') as HTMLImageElement
      expect(img.getAttribute('sizes')).toBe(`${Math.ceil(px(button.style.width))}px`)
    })
  })

  it('puts fewer photos in a row on a narrow wall', () => {
    const { unmount } = render(
      <PhotoWall photos={photos} themeTitle='Travel' total={10} onOpen={() => {}} />
    )
    const wideRows = screen.getByTestId('photo-wall').children.length
    unmount()

    wallWidth.current = 360
    render(<PhotoWall photos={photos} themeTitle='Travel' total={10} onOpen={() => {}} />)

    expect(screen.getByTestId('photo-wall').children.length).toBeGreaterThan(wideRows)
  })

  it('renders no rows until the wall has been measured', () => {
    wallWidth.current = 0

    render(<PhotoWall photos={photos} themeTitle='Travel' total={10} onOpen={() => {}} />)

    expect(screen.getByTestId('photo-wall')).toBeEmptyDOMElement()
  })

  it('reports the index and the button when a photo is activated', () => {
    const onOpen = vi.fn()
    render(<PhotoWall photos={photos} themeTitle='Travel' total={10} onOpen={onOpen} />)
    const fourth = screen.getByRole('button', { name: 'Photo 4' })

    fireEvent.click(fourth)

    expect(onOpen).toHaveBeenCalledWith(3, fourth)
  })

  it('names a photo by its alt text from WordPress', () => {
    render(
      <PhotoWall
        photos={[landscape(1, 'Sunset over the bay')]}
        themeTitle='Travel'
        total={1}
        onOpen={() => {}}
      />
    )

    expect(screen.getByRole('button', { name: 'Sunset over the bay' })).toBeInTheDocument()
  })

  it('names a photo without alt text by its theme and position in the whole theme', () => {
    render(
      <PhotoWall
        photos={[landscape(1), landscape(2, ''), landscape(3, '  ')]}
        themeTitle='Travel'
        total={80}
        onOpen={() => {}}
      />
    )

    expect(screen.getByRole('button', { name: 'Travel, photo 2 of 80' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Travel, photo 3 of 80' })).toBeInTheDocument()
  })

  it('fetches only the very first photo at high priority', () => {
    render(
      <PhotoWall
        photos={[landscape(1), landscape(2), landscape(3), landscape(4)]}
        themeTitle='Travel'
        total={4}
        onOpen={() => {}}
      />
    )

    const images = screen.getAllByRole('img')
    expect(images[0]).toHaveAttribute('fetchpriority', 'high')
    expect(images.slice(1).every(image => !image.hasAttribute('fetchpriority'))).toBe(true)
  })

  it('loads the first rows eagerly and the rest lazily', () => {
    const many = Array.from({ length: 30 }, (_, i) => landscape(i + 1))
    render(<PhotoWall photos={many} themeTitle='Travel' total={30} onOpen={() => {}} />)

    const rows = [...screen.getByTestId('photo-wall').children]
    const loadingOf = (row: Element) =>
      [...row.querySelectorAll('img')].map(img => img.getAttribute('loading'))

    expect(new Set(loadingOf(rows[0]))).toEqual(new Set(['eager']))
    expect(new Set(loadingOf(rows[1]))).toEqual(new Set(['eager']))
    expect(new Set(loadingOf(rows[2]))).toEqual(new Set(['lazy']))
  })

  it('gives every photo button a type and a visible keyboard focus style', () => {
    render(<PhotoWall photos={photos} themeTitle='Travel' total={10} onOpen={() => {}} />)

    screen.getAllByRole('button').forEach(button => {
      expect(button).toHaveAttribute('type', 'button')
      expect(button.className).toContain('focus-visible:outline')
    })
  })

  it('keeps earlier rows in place when more photos are appended', () => {
    const many = Array.from({ length: 12 }, (_, i) => landscape(i + 1))
    const { rerender } = render(
      <PhotoWall photos={many.slice(0, 6)} themeTitle='Travel' total={12} onOpen={() => {}} />
    )
    const firstRow = screen.getByTestId('photo-wall').children[0]

    rerender(<PhotoWall photos={many} themeTitle='Travel' total={12} onOpen={() => {}} />)

    // Same DOM node: the row was kept, not rebuilt, so it does not re-animate.
    expect(screen.getByTestId('photo-wall').children[0]).toBe(firstRow)
    expect(screen.getAllByRole('button')).toHaveLength(12)
  })
})
