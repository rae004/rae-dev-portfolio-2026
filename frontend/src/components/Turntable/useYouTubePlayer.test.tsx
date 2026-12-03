import { act, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useYouTubePlayer, type UseYouTubePlayerReturn } from './useYouTubePlayer'
import type { YouTubeIframeApi } from './youtubeTypes'

class FakeYouTubePlayer {
  static instances: FakeYouTubePlayer[] = []
  playVideo = vi.fn()
  pauseVideo = vi.fn()
  stopVideo = vi.fn()
  cueVideoById = vi.fn()
  loadVideoById = vi.fn()
  getCurrentTime = vi.fn(() => 42)
  getDuration = vi.fn(() => 210)
  getPlayerState = vi.fn(() => 1)
  destroy = vi.fn()
  private onReady?: (event: { target: FakeYouTubePlayer }) => void
  /** Reports a player state the way the real player does (5 = video cued). */
  emitState: (state: number) => void

  constructor(
    _el: string | HTMLElement,
    options: {
      events?: {
        onReady?: (e: { target: FakeYouTubePlayer }) => void
        onStateChange?: (e: { data: number }) => void
      }
    }
  ) {
    FakeYouTubePlayer.instances.push(this)
    this.onReady = options.events?.onReady
    this.emitState = state => options.events?.onStateChange?.({ data: state })
    queueMicrotask(() => this.onReady?.({ target: this }))
  }
}

// Test harness component — needed because the hook's containerRef must be
// attached to a real rendered DOM node before the player can be constructed.
const Harness = ({ onApi }: { onApi: (api: UseYouTubePlayerReturn) => void }) => {
  const api = useYouTubePlayer()
  onApi(api)
  return <div ref={api.containerRef} />
}

describe('useYouTubePlayer', () => {
  let latestApi: UseYouTubePlayerReturn

  beforeEach(() => {
    FakeYouTubePlayer.instances = []
    window.YT = { Player: FakeYouTubePlayer as unknown as YouTubeIframeApi['Player'] }
  })

  afterEach(() => {
    delete window.YT
    delete window.onYouTubeIframeAPIReady
  })

  const renderHarness = () => render(<Harness onApi={api => (latestApi = api)} />)

  it('loads nothing from YouTube until the player is needed', async () => {
    renderHarness()
    await act(async () => {})

    expect(FakeYouTubePlayer.instances).toHaveLength(0)
    expect(latestApi.isReady).toBe(false)
    expect(latestApi.getProgress()).toBeNull()
  })

  it('becomes ready once preloaded and the player fires onReady', async () => {
    renderHarness()
    act(() => latestApi.preload())

    await waitFor(() => expect(latestApi.isReady).toBe(true))
    expect(FakeYouTubePlayer.instances).toHaveLength(1)
  })

  it('loads the player on the first cue and runs it, and a later play, once ready', async () => {
    renderHarness()

    act(() => latestApi.cue('abc123'))
    act(() => latestApi.play())
    await waitFor(() => expect(latestApi.isReady).toBe(true))

    expect(FakeYouTubePlayer.instances).toHaveLength(1)
    const player = FakeYouTubePlayer.instances[0]
    expect(player.cueVideoById).toHaveBeenCalledWith('abc123')
    expect(player.playVideo).toHaveBeenCalledTimes(1)
    expect(player.cueVideoById.mock.invocationCallOrder[0]).toBeLessThan(
      player.playVideo.mock.invocationCallOrder[0]
    )
  })

  it('reports a track as cued only once the player says so, and again after each new cue', async () => {
    renderHarness()
    act(() => latestApi.cue('abc123'))
    await waitFor(() => expect(latestApi.isReady).toBe(true))
    expect(latestApi.isCued).toBe(false)

    act(() => FakeYouTubePlayer.instances[0].emitState(5))
    expect(latestApi.isCued).toBe(true)

    act(() => latestApi.cue('def456'))
    expect(latestApi.isCued).toBe(false)

    act(() => FakeYouTubePlayer.instances[0].emitState(5))
    expect(latestApi.isCued).toBe(true)
  })

  it('creates only one player however many times it is asked for', async () => {
    renderHarness()
    act(() => latestApi.preload())
    act(() => latestApi.preload())
    act(() => latestApi.cue('abc123'))
    await waitFor(() => expect(latestApi.isReady).toBe(true))

    expect(FakeYouTubePlayer.instances).toHaveLength(1)
  })

  it('play/pause/stop call through to the underlying player', async () => {
    renderHarness()
    act(() => latestApi.preload())
    await waitFor(() => expect(latestApi.isReady).toBe(true))

    act(() => latestApi.play())
    act(() => latestApi.pause())
    act(() => latestApi.stop())

    const player = FakeYouTubePlayer.instances[0]
    expect(player.playVideo).toHaveBeenCalledTimes(1)
    expect(player.pauseVideo).toHaveBeenCalledTimes(1)
    expect(player.stopVideo).toHaveBeenCalledTimes(1)
  })

  it('getProgress reads currentTime/duration through from the player', async () => {
    renderHarness()
    act(() => latestApi.preload())
    await waitFor(() => expect(latestApi.isReady).toBe(true))

    expect(latestApi.getProgress()).toEqual({ currentTime: 42, duration: 210 })
  })

  it('destroys the player on unmount', async () => {
    const { unmount } = renderHarness()
    act(() => latestApi.preload())
    await waitFor(() => expect(latestApi.isReady).toBe(true))

    const player = FakeYouTubePlayer.instances[0]
    unmount()

    expect(player.destroy).toHaveBeenCalledTimes(1)
  })
})
