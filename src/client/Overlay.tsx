import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { type OverlayBus } from './bus.ts'

export function createOverlay(bus: OverlayBus): () => JSX.Element | null {
  return function EldenOverlay(): JSX.Element | null {
    const { current } = useSyncExternalStore(bus.subscribe, bus.getSnapshot, bus.getSnapshot)
    const frameRef = useRef<HTMLDivElement | null>(null)
    const textRef = useRef<HTMLParagraphElement | null>(null)
    const glyphsRef = useRef<HTMLSpanElement | null>(null)
    // The ghost copy is scaled ×1.11, so it hits the screen edge first.
    const echoScale = current !== null && current.def.tone !== 'death' ? 1.11 : 1

    // Shrink the font when the line would not fit the viewport.
    useLayoutEffect(() => {
      let live = true

      const fit = (): void => {
        const frame = frameRef.current
        const text = textRef.current
        const glyphs = glyphsRef.current
        if (!live || frame === null || text === null || glyphs === null) {
          return
        }

        text.style.setProperty('--dsh-elden-fit', '100vw')
        const style = getComputedStyle(text)
        const design = Number.parseFloat(style.fontSize)
        const padding =
          Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight)
        const available = frame.clientWidth - padding

        const natural = glyphs.getBoundingClientRect().width * echoScale

        if (!(natural > available) || !(design > 0) || !(natural > 0)) return
        text.style.setProperty('--dsh-elden-fit', `${(design * available) / natural}px`)
      }

      fit()
      // If the embedded font has not decoded yet, the first measurement is
      // zero-width — measure again once it is ready.
      if (typeof document !== 'undefined' && document.fonts.status !== 'loaded') {
        void document.fonts.ready.then(fit)
      }

      return () => {
        live = false
      }
    }, [current?.key, echoScale])

    if (current === null) return null

    const { def } = current
    return (
      <div
        // Remounting on the key restarts the CSS animation.
        key={current.key}
        ref={frameRef}
        className={`dsh-elden dsh-elden--${def.tone}`}
        style={{ ['--dsh-elden-duration' as string]: `${def.durationMs}ms` } as Record<string, string>}
        aria-hidden="true"
      >
        <div className="dsh-elden__veil" />
        <p ref={textRef} className="dsh-elden__text">
          <span className="dsh-elden__echo">{def.text}</span>
          <span className="dsh-elden__glyphs" ref={glyphsRef}>
            {def.text}
          </span>
        </p>
      </div>
    )
  }
}
