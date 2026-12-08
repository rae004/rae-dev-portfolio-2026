import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Controlled open state for a DaisyUI dropdown, so it does not depend on
 * focus staying inside it. Closes on Escape (focus goes back to the button),
 * on a press outside, and when focus moves to something outside it.
 *
 * Attach `containerRef`, `onKeyDown` and `onBlur` to the wrapper, `buttonRef`
 * and `toggle` to the trigger, and call `close` when a choice is made.
 */
export function useDropdown() {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  const close = useCallback(() => setOpen(false), [])
  const toggle = useCallback(() => setOpen(value => !value), [])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  const onKeyDown = useCallback((event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      setOpen(false)
      buttonRef.current?.focus()
    }
  }, [])

  const onBlur = useCallback((event: React.FocusEvent) => {
    const next = event.relatedTarget as Node | null
    // A null target (a press on plain page area) is handled by the pointer
    // listener above, so a press on the menu's own padding does not close it.
    if (next && !containerRef.current?.contains(next)) {
      setOpen(false)
    }
  }, [])

  return { open, close, toggle, containerRef, buttonRef, onKeyDown, onBlur }
}
