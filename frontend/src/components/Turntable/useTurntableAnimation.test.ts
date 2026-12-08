import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTurntableAnimation } from './useTurntableAnimation'
import {
  PLATTER_REVOLUTION_MS,
  RECORD_DROP_DURATION_MS,
  REDUCED_MOTION_DURATION_MS,
  TONEARM_CUE_ANGLE,
  TONEARM_CUE_DURATION_MS,
  TONEARM_END_ANGLE,
  TONEARM_REST_ANGLE,
  TONEARM_RETURN_DURATION_MS,
} from './turntableConfig'

type AnimationHandle = {
  pause: ReturnType<typeof vi.fn>
  resume: ReturnType<typeof vi.fn>
  revert: ReturnType<typeof vi.fn>
}

const animateMock = vi.hoisted(() => vi.fn())
const scopeRevertMock = vi.hoisted(() => vi.fn())
const createScopeMock = vi.hoisted(() => vi.fn())

// A minimal stand-in for anime.js's scope: `scope.add(cb)` runs the setup
// callback, and `self.add(name, fn)` inside it registers a scope method.
// The hook's own logic (what each method does to the DOM, and which
// animations it starts, pauses and reverts) runs for real.
vi.mock('animejs', () => ({
  animate: animateMock,
  createScope: createScopeMock,
}))

const FRAME_MS = 16

const buildTurntable = ({ withPivot = true } = {}) => {
  const root = document.createElement('div')
  root.innerHTML = `
    <div data-part="platter"></div>
    <div data-part="record" style="opacity: 0"></div>
    ${withPivot ? '<div data-part="tonearm-pivot"></div>' : ''}
  `
  document.body.appendChild(root)
  return {
    root,
    record: root.querySelector<HTMLElement>('[data-part="record"]')!,
    pivot: root.querySelector<HTMLElement>('[data-part="tonearm-pivot"]'),
  }
}

const setReducedMotion = (matches: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => ({ matches, media: query })),
  })
}

const mountHook = (root: HTMLDivElement | null) =>
  renderHook(() => useTurntableAnimation({ current: root }))

const angleOf = (el: HTMLElement) => parseFloat(el.style.rotate)

// The animate() calls so far, as { targets, params, handle }.
const animations = () =>
  animateMock.mock.calls.map(([targets, params], i) => ({
    targets,
    params,
    handle: animateMock.mock.results[i].value as AnimationHandle,
  }))

describe('useTurntableAnimation', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
    })
    setReducedMotion(false)

    animateMock.mockReset()
    animateMock.mockImplementation(() => ({
      pause: vi.fn(),
      resume: vi.fn(),
      revert: vi.fn(),
    }))
    scopeRevertMock.mockReset()
    createScopeMock.mockReset()
    createScopeMock.mockImplementation(() => {
      const methods: Record<string, (...args: unknown[]) => void> = {}
      const scope = {
        methods,
        revert: scopeRevertMock,
        add(setup: (self: unknown) => void) {
          setup({
            add: (name: string, fn: (...args: unknown[]) => void) => {
              methods[name] = fn
            },
          })
          return scope
        },
      }
      return scope
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  describe('setup and teardown', () => {
    it('scopes its animations to the turntable root element', () => {
      const { root } = buildTurntable()

      mountHook(root)

      expect(createScopeMock).toHaveBeenCalledWith({ root })
    })

    it('reverts the scope on unmount so no animation outlives the turntable', () => {
      const { root } = buildTurntable()
      const { unmount } = mountHook(root)
      expect(scopeRevertMock).not.toHaveBeenCalled()

      unmount()

      expect(scopeRevertMock).toHaveBeenCalledTimes(1)
    })

    it('keeps the same control functions across re-renders', () => {
      const { root } = buildTurntable()
      const { result, rerender } = mountHook(root)
      const first = result.current

      rerender()

      expect(result.current.cueRecord).toBe(first.cueRecord)
      expect(result.current.seekTonearm).toBe(first.seekTonearm)
      expect(result.current.returnTonearm).toBe(first.returnTonearm)
    })
  })

  describe('cueRecord', () => {
    it('reveals the record immediately, with no fade', () => {
      const { root, record } = buildTurntable()
      const { result } = mountHook(root)

      result.current.cueRecord(vi.fn())

      expect(record.style.opacity).toBe('1')
      expect(animateMock).not.toHaveBeenCalled()
    })

    it('swings the tonearm from rest to the cue position, then reports completion', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)
      const onComplete = vi.fn()

      result.current.cueRecord(onComplete)
      vi.advanceTimersByTime(FRAME_MS)
      expect(angleOf(pivot!)).toBeCloseTo(TONEARM_REST_ANGLE, 0)

      vi.advanceTimersByTime(TONEARM_CUE_DURATION_MS / 2)
      expect(angleOf(pivot!)).toBeGreaterThan(TONEARM_REST_ANGLE)
      expect(angleOf(pivot!)).toBeLessThan(TONEARM_CUE_ANGLE)
      expect(onComplete).not.toHaveBeenCalled()

      vi.advanceTimersByTime(TONEARM_CUE_DURATION_MS)
      expect(angleOf(pivot!)).toBe(TONEARM_CUE_ANGLE)
      expect(onComplete).toHaveBeenCalledTimes(1)
    })

    it('moves the tonearm monotonically toward the record', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)

      result.current.cueRecord(vi.fn())
      const angles: number[] = []
      for (let elapsed = 0; elapsed < TONEARM_CUE_DURATION_MS + 2 * FRAME_MS; elapsed += FRAME_MS) {
        vi.advanceTimersByTime(FRAME_MS)
        angles.push(angleOf(pivot!))
      }

      angles.slice(1).forEach((angle, i) => expect(angle).toBeGreaterThanOrEqual(angles[i]))
      expect(angles.at(-1)).toBe(TONEARM_CUE_ANGLE)
    })

    it('reports completion straight away when there is no tonearm to move', () => {
      const { root, record } = buildTurntable({ withPivot: false })
      const { result } = mountHook(root)
      const onComplete = vi.fn()

      result.current.cueRecord(onComplete)

      expect(onComplete).toHaveBeenCalledTimes(1)
      expect(record.style.opacity).toBe('1')
    })

    it('restarts cleanly when cued again mid-swing, completing only the latest cue', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)
      const first = vi.fn()
      const second = vi.fn()

      result.current.cueRecord(first)
      vi.advanceTimersByTime(TONEARM_CUE_DURATION_MS / 2)
      result.current.cueRecord(second)
      vi.advanceTimersByTime(TONEARM_CUE_DURATION_MS + 2 * FRAME_MS)

      expect(first).not.toHaveBeenCalled()
      expect(second).toHaveBeenCalledTimes(1)
      expect(angleOf(pivot!)).toBe(TONEARM_CUE_ANGLE)
    })

    it('cancels a record still lifting off from the previous song before revealing it', () => {
      const { root, record } = buildTurntable()
      const { result } = mountHook(root)
      result.current.returnTonearm(vi.fn())
      const [hide] = animations()

      result.current.cueRecord(vi.fn())

      // Otherwise the finished hide animation could keep the record invisible.
      expect(hide.handle.revert).toHaveBeenCalledTimes(1)
      expect(record.style.opacity).toBe('1')
    })
  })

  describe('platter spin', () => {
    it('spins the platter and record together at one revolution per 33⅓ rpm turn, forever', () => {
      const { root } = buildTurntable()
      const { result } = mountHook(root)

      result.current.spinStart()

      expect(animateMock).toHaveBeenCalledTimes(1)
      const [spin] = animations()
      expect(spin.targets).toEqual(['[data-part="platter"]', '[data-part="record"]'])
      expect(spin.params).toMatchObject({
        rotate: '360deg',
        duration: PLATTER_REVOLUTION_MS,
        loop: true,
        ease: 'linear',
      })
      expect(PLATTER_REVOLUTION_MS).toBeCloseTo(1800, 6)
    })

    it('pauses and resumes the running spin', () => {
      const { root } = buildTurntable()
      const { result } = mountHook(root)
      result.current.spinStart()
      const [spin] = animations()

      result.current.spinPause()
      expect(spin.handle.pause).toHaveBeenCalledTimes(1)
      expect(spin.handle.resume).not.toHaveBeenCalled()

      result.current.spinResume()
      expect(spin.handle.resume).toHaveBeenCalledTimes(1)
    })

    it('ignores pause and resume when nothing is spinning', () => {
      const { root } = buildTurntable()
      const { result } = mountHook(root)

      expect(() => {
        result.current.spinPause()
        result.current.spinResume()
      }).not.toThrow()
      expect(animateMock).not.toHaveBeenCalled()
    })
  })

  describe('returnTonearm', () => {
    it('resets the spin instead of pausing it, so the next song starts from a clean rotation', () => {
      const { root } = buildTurntable()
      const { result } = mountHook(root)
      result.current.spinStart()
      const [spin] = animations()

      result.current.returnTonearm(vi.fn())

      expect(spin.handle.revert).toHaveBeenCalledTimes(1)
      expect(spin.handle.pause).not.toHaveBeenCalled()

      // The reverted spin is forgotten: pausing now must not touch it.
      result.current.spinPause()
      expect(spin.handle.pause).not.toHaveBeenCalled()
    })

    it('starts a fresh spin for the next song', () => {
      const { root } = buildTurntable()
      const { result } = mountHook(root)
      result.current.spinStart()
      result.current.returnTonearm(vi.fn())

      result.current.spinStart()

      const spins = animations().filter(a => Array.isArray(a.targets))
      expect(spins).toHaveLength(2)
      expect(spins[1].handle).not.toBe(spins[0].handle)
      result.current.spinPause()
      expect(spins[1].handle.pause).toHaveBeenCalledTimes(1)
    })

    it('lifts the record off the platter and fades it out', () => {
      const { root } = buildTurntable()
      const { result } = mountHook(root)

      result.current.returnTonearm(vi.fn())

      const [hide] = animations()
      expect(hide.targets).toBe('[data-part="record"]')
      expect(hide.params).toMatchObject({
        translateY: ['0%', '-7.5%'],
        opacity: [1, 0],
        duration: RECORD_DROP_DURATION_MS,
      })
    })

    it('swings the tonearm from wherever playback left it back to rest', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)
      const onComplete = vi.fn()
      result.current.seekTonearm(1)
      expect(angleOf(pivot!)).toBe(TONEARM_END_ANGLE)

      result.current.returnTonearm(onComplete)
      vi.advanceTimersByTime(FRAME_MS)
      // Starts from the end-of-record angle, not a jump back to the cue angle.
      expect(angleOf(pivot!)).toBeCloseTo(TONEARM_END_ANGLE, 0)
      expect(onComplete).not.toHaveBeenCalled()

      vi.advanceTimersByTime(TONEARM_RETURN_DURATION_MS + FRAME_MS)
      expect(angleOf(pivot!)).toBe(TONEARM_REST_ANGLE)
      expect(onComplete).toHaveBeenCalledTimes(1)
    })

    it('assumes the cue position when the tonearm has no recorded angle', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)

      result.current.returnTonearm(vi.fn())
      vi.advanceTimersByTime(FRAME_MS)

      expect(angleOf(pivot!)).toBeCloseTo(TONEARM_CUE_ANGLE, 0)
    })

    it('interrupts a cue still in progress, so only the return completes', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)
      const onCued = vi.fn()
      const onReturned = vi.fn()

      result.current.cueRecord(onCued)
      vi.advanceTimersByTime(TONEARM_CUE_DURATION_MS / 2)
      result.current.returnTonearm(onReturned)
      vi.advanceTimersByTime(TONEARM_CUE_DURATION_MS + TONEARM_RETURN_DURATION_MS)

      expect(onCued).not.toHaveBeenCalled()
      expect(onReturned).toHaveBeenCalledTimes(1)
      expect(angleOf(pivot!)).toBe(TONEARM_REST_ANGLE)
    })

    it('replaces a lift-off already in progress rather than stacking a second one', () => {
      const { root } = buildTurntable()
      const { result } = mountHook(root)

      result.current.returnTonearm(vi.fn())
      result.current.returnTonearm(vi.fn())

      const [firstHide, secondHide] = animations()
      expect(firstHide.handle.revert).toHaveBeenCalledTimes(1)
      expect(secondHide.handle.revert).not.toHaveBeenCalled()
    })

    it('still lifts the record and reports completion when there is no tonearm', () => {
      const { root } = buildTurntable({ withPivot: false })
      const { result } = mountHook(root)
      const onComplete = vi.fn()

      result.current.returnTonearm(onComplete)

      expect(onComplete).toHaveBeenCalledTimes(1)
      expect(animations()).toHaveLength(1)
    })
  })

  describe('seekTonearm', () => {
    it('sits at the cue angle at the start of a song and the end angle at the finish', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)

      result.current.seekTonearm(0)
      expect(angleOf(pivot!)).toBe(TONEARM_CUE_ANGLE)

      result.current.seekTonearm(1)
      expect(angleOf(pivot!)).toBe(TONEARM_END_ANGLE)
    })

    it('eases the sweep so the needle stays near the outer edge for most of the song', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)
      const sweep = TONEARM_END_ANGLE - TONEARM_CUE_ANGLE

      result.current.seekTonearm(0.5)

      // Halfway through the song the arm has covered a quarter of its travel.
      expect(angleOf(pivot!)).toBeCloseTo(TONEARM_CUE_ANGLE + sweep * 0.25, 6)
    })

    it('never moves backwards as playback advances', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)

      const angles = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1].map(progress => {
        result.current.seekTonearm(progress)
        return angleOf(pivot!)
      })

      angles.slice(1).forEach((angle, i) => expect(angle).toBeGreaterThan(angles[i]))
    })

    it('does not rewrite the angle for a change too small to see', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)

      result.current.seekTonearm(0.5)
      const written = pivot!.style.rotate
      // One frame later in a three-minute song: about 0.002 degrees further.
      result.current.seekTonearm(0.5001)

      expect(pivot!.style.rotate).toBe(written)
    })

    it('writes the angle again once the arm has moved a visible amount', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)

      result.current.seekTonearm(0.5)
      const before = angleOf(pivot!)
      result.current.seekTonearm(0.51)

      expect(angleOf(pivot!)).toBeGreaterThan(before)
    })

    it('still reaches the exact end angle after a skipped update', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)

      result.current.seekTonearm(0.9999)
      result.current.seekTonearm(1)

      expect(angleOf(pivot!)).toBe(TONEARM_END_ANGLE)
    })

    it.each([
      ['below 0', -0.5, TONEARM_CUE_ANGLE],
      ['above 1', 1.7, TONEARM_END_ANGLE],
    ])('clamps progress %s so the arm stays on the record', (_case, progress, expected) => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)

      result.current.seekTonearm(progress)

      expect(angleOf(pivot!)).toBe(expected)
    })

    it('takes over from a cue swing still in progress', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)
      const onCued = vi.fn()
      result.current.cueRecord(onCued)
      vi.advanceTimersByTime(TONEARM_CUE_DURATION_MS / 2)

      result.current.seekTonearm(1)
      vi.advanceTimersByTime(TONEARM_CUE_DURATION_MS)

      // The abandoned swing must not drag the arm back or fire its callback.
      expect(angleOf(pivot!)).toBe(TONEARM_END_ANGLE)
      expect(onCued).not.toHaveBeenCalled()
    })

    it('does nothing when there is no tonearm', () => {
      const { root } = buildTurntable({ withPivot: false })
      const { result } = mountHook(root)

      expect(() => result.current.seekTonearm(0.5)).not.toThrow()
    })
  })

  describe('with prefers-reduced-motion', () => {
    beforeEach(() => {
      setReducedMotion(true)
    })

    it('does not spin the platter', () => {
      const { root } = buildTurntable()
      const { result } = mountHook(root)

      result.current.spinStart()

      expect(animateMock).not.toHaveBeenCalled()
      expect(() => {
        result.current.spinPause()
        result.current.spinResume()
      }).not.toThrow()
    })

    it('snaps the tonearm to the cue position and still reports completion', () => {
      const { root, pivot, record } = buildTurntable()
      const { result } = mountHook(root)
      const onComplete = vi.fn()

      result.current.cueRecord(onComplete)
      vi.advanceTimersByTime(2 * FRAME_MS)

      expect(REDUCED_MOTION_DURATION_MS).toBeLessThan(FRAME_MS)
      expect(angleOf(pivot!)).toBe(TONEARM_CUE_ANGLE)
      expect(record.style.opacity).toBe('1')
      expect(onComplete).toHaveBeenCalledTimes(1)
    })

    it('snaps the tonearm back to rest and hides the record without a drawn-out lift', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)
      const onComplete = vi.fn()

      result.current.returnTonearm(onComplete)
      vi.advanceTimersByTime(2 * FRAME_MS)

      expect(angleOf(pivot!)).toBe(TONEARM_REST_ANGLE)
      expect(onComplete).toHaveBeenCalledTimes(1)
      expect(animations()[0].params.duration).toBe(REDUCED_MOTION_DURATION_MS)
    })

    it('still tracks playback progress with the tonearm', () => {
      const { root, pivot } = buildTurntable()
      const { result } = mountHook(root)

      result.current.seekTonearm(1)

      expect(angleOf(pivot!)).toBe(TONEARM_END_ANGLE)
    })
  })

  describe('before the turntable element exists', () => {
    it('reports completion and leaves the DOM alone when the root ref is empty', () => {
      const { result } = mountHook(null)
      const onCued = vi.fn()
      const onReturned = vi.fn()

      result.current.cueRecord(onCued)
      result.current.seekTonearm(0.5)
      result.current.returnTonearm(onReturned)

      expect(createScopeMock).toHaveBeenCalledWith({ root: undefined })
      expect(onCued).toHaveBeenCalledTimes(1)
      expect(onReturned).toHaveBeenCalledTimes(1)
    })
  })
})
