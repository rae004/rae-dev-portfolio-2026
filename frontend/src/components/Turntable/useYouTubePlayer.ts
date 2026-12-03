import { useCallback, useEffect, useRef, useState } from 'react'
import { YT_PLAYER_STATE, type YouTubePlayer, type YouTubePlayerEvent } from './youtubeTypes'

const YT_IFRAME_API_SRC = 'https://www.youtube.com/iframe_api'
const YT_SCRIPT_ID = 'youtube-iframe-api'

// Module-level singleton so multiple hook instances (or StrictMode's double
// effect invocation) never inject the script twice or clobber each other's
// window.onYouTubeIframeAPIReady callback.
let apiReadyPromise: Promise<void> | null = null

function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve()
  if (apiReadyPromise) return apiReadyPromise

  apiReadyPromise = new Promise(resolve => {
    const previousCallback = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previousCallback?.()
      resolve()
    }

    if (!document.getElementById(YT_SCRIPT_ID)) {
      const script = document.createElement('script')
      script.id = YT_SCRIPT_ID
      script.src = YT_IFRAME_API_SRC
      document.head.appendChild(script)
    }
  })

  return apiReadyPromise
}

export interface YouTubeProgress {
  currentTime: number
  duration: number
}

export interface UseYouTubePlayerReturn {
  isReady: boolean
  /**
   * The last cued video is loaded and can be played. False from `cue` until
   * the player reports it. Sending play before then is rejected by the player
   * (error 2), so the Play control must wait for this.
   */
  isCued: boolean
  containerRef: React.RefObject<HTMLDivElement | null>
  /**
   * Start loading the player now, ahead of the first cue/play. Call it when a
   * visitor shows interest in the turntable, so the player is ready sooner.
   */
  preload: () => void
  cue: (videoId: string) => void
  play: () => void
  pause: () => void
  stop: () => void
  getProgress: () => YouTubeProgress | null
}

// Wraps the YouTube IFrame Player API: script loading, player lifecycle,
// and simple imperative playback controls. Gated behind an explicit Play
// button click elsewhere, so autoplay-with-sound is not a concern here.
//
// Nothing is loaded from YouTube until the player is first needed: `preload`,
// or the first cue/play/pause/stop. The player is over 1 MB of script, and
// most visitors to the page it sits on never play a track.
export const useYouTubePlayer = (
  onStateChange?: (state: number) => void,
  onError?: (errorCode: number) => void
): UseYouTubePlayerReturn => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const playerRef = useRef<YouTubePlayer | null>(null)
  const isReadyRef = useRef(false)
  // Player creation is async (script load + iframe handshake), so calls
  // made before onReady fires would otherwise silently no-op. Queue them
  // and flush in order once the player is actually ready.
  const pendingActionsRef = useRef<Array<() => void>>([])
  const onStateChangeRef = useRef(onStateChange)
  onStateChangeRef.current = onStateChange
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError
  const [isReady, setIsReady] = useState(false)
  const [isRequested, setIsRequested] = useState(false)
  const [isCued, setIsCued] = useState(false)

  const preload = useCallback(() => setIsRequested(true), [])

  const callOrQueue = useCallback((action: () => void) => {
    if (isReadyRef.current) {
      action()
    } else {
      pendingActionsRef.current.push(action)
      setIsRequested(true)
    }
  }, [])

  useEffect(() => {
    // No cleanup for this branch: the cleanup below empties the queue, and it
    // would run when the request arrives and discard the action that made it.
    if (!isRequested) return

    let cancelled = false

    loadYouTubeIframeApi().then(() => {
      if (cancelled || !containerRef.current || !window.YT) return

      playerRef.current = new window.YT.Player(containerRef.current, {
        width: 200,
        height: 113,
        playerVars: {
          controls: 0,
          disablekb: 1,
          modestbranding: 1,
          // Without an explicit origin, the player's postMessage security
          // check can fail and misreport a perfectly embeddable video as
          // error 101/150 ("embedding disabled") — a well-known IFrame API
          // gotcha, not a real restriction on the video itself.
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            isReadyRef.current = true
            setIsReady(true)
            const queued = pendingActionsRef.current
            pendingActionsRef.current = []
            queued.forEach(action => action())
          },
          onStateChange: (event: YouTubePlayerEvent) => {
            if (event.data === YT_PLAYER_STATE.CUED) setIsCued(true)
            onStateChangeRef.current?.(event.data)
          },
          onError: (event: YouTubePlayerEvent) => onErrorRef.current?.(event.data),
        },
      })
    })

    return () => {
      cancelled = true
      isReadyRef.current = false
      pendingActionsRef.current = []
      playerRef.current?.destroy()
      playerRef.current = null
    }
  }, [isRequested])

  const cue = useCallback(
    (videoId: string) => {
      setIsCued(false)
      callOrQueue(() => playerRef.current?.cueVideoById(videoId))
    },
    [callOrQueue]
  )

  const play = useCallback(() => {
    callOrQueue(() => playerRef.current?.playVideo())
  }, [callOrQueue])

  const pause = useCallback(() => {
    callOrQueue(() => playerRef.current?.pauseVideo())
  }, [callOrQueue])

  const stop = useCallback(() => {
    callOrQueue(() => playerRef.current?.stopVideo())
  }, [callOrQueue])

  const getProgress = useCallback((): YouTubeProgress | null => {
    const player = playerRef.current
    if (!player) return null
    const duration = player.getDuration()
    if (!duration) return null
    return { currentTime: player.getCurrentTime(), duration }
  }, [])

  return { isReady, isCued, containerRef, preload, cue, play, pause, stop, getProgress }
}
