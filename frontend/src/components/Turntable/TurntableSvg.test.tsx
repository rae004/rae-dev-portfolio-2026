import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import TurntableSvg, { TurntableShadow } from './TurntableSvg'

describe('TurntableSvg', () => {
  it('renders without throwing and includes every expected landmark part', () => {
    const { container } = render(<TurntableSvg />)

    const expectedParts = [
      'base',
      'strobe-window',
      'indicator-light',
      'platter',
      'platter-rim-ticks',
      'record',
      'record-label',
      'spindle-hole',
      'pitch-fader',
      'quartz-knob',
      'start-stop-button',
      'speed-selector',
      'tonearm-assembly',
      'tonearm-pivot',
      'tonearm-arm',
      'headshell',
      'tonearm-rest-peg',
    ]

    for (const part of expectedParts) {
      expect(container.querySelector(`[data-part="${part}"]`)).not.toBeNull()
    }
  })
})

describe('TurntableShadow', () => {
  it('draws the same outline as the turntable base, so the shadow matches the deck', () => {
    const deck = render(<TurntableSvg />).container.querySelector('[data-part="base"]')!
    const shadow = render(<TurntableShadow />).container.querySelector('[data-part="shadow"] rect')!

    for (const attribute of ['x', 'y', 'width', 'height', 'rx', 'stroke-width']) {
      expect(shadow.getAttribute(attribute)).toBe(deck.getAttribute(attribute))
    }
  })

  it('is hidden from assistive technology', () => {
    const { container } = render(<TurntableShadow />)

    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
  })
})
