import { vi } from 'vitest'

/**
 * A controllable IntersectionObserver for tests (jsdom has none).
 *
 *   const io = installIntersectionObserverMock()
 *   render(...)
 *   io.intersect(element)        // that element scrolled into view
 *   io.intersectAll()            // everything observed did
 *
 * Call `vi.unstubAllGlobals()` afterwards to remove it.
 */
export function installIntersectionObserverMock() {
  interface Registered {
    callback: IntersectionObserverCallback
    elements: Set<Element>
    options?: IntersectionObserverInit
    observer: IntersectionObserver
  }
  const registered: Registered[] = []

  class MockIntersectionObserver {
    private entry: Registered

    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      this.entry = {
        callback,
        elements: new Set(),
        options,
        observer: this as unknown as IntersectionObserver,
      }
      registered.push(this.entry)
    }

    observe(element: Element) {
      this.entry.elements.add(element)
    }

    unobserve(element: Element) {
      this.entry.elements.delete(element)
    }

    disconnect() {
      this.entry.elements.clear()
    }

    takeRecords() {
      return []
    }
  }

  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver)

  const fire = (entry: Registered, element: Element, isIntersecting: boolean) => {
    entry.callback(
      [{ isIntersecting, target: element } as IntersectionObserverEntry],
      entry.observer
    )
  }

  return {
    /** Observers currently watching at least one element. */
    get active() {
      return registered.filter(entry => entry.elements.size > 0)
    },
    /** Every element being observed right now. */
    get observed(): Element[] {
      return registered.flatMap(entry => [...entry.elements])
    },
    /** The options each observer was created with. */
    get options() {
      return registered.map(entry => entry.options)
    },
    intersect(element: Element, isIntersecting = true) {
      registered
        .filter(entry => entry.elements.has(element))
        .forEach(entry => fire(entry, element, isIntersecting))
    },
    intersectAll(isIntersecting = true) {
      registered.forEach(entry => {
        ;[...entry.elements].forEach(element => fire(entry, element, isIntersecting))
      })
    },
  }
}
