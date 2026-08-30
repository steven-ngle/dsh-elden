import { type OverlayDef, type OverlayLevel } from './overlays.ts'

export interface Showing {
  readonly def: OverlayDef
  readonly key: number
}

// One shared instance: getSnapshot must return the same reference while
// nothing changed, or useSyncExternalStore re-renders forever.
const IDLE: { readonly current: Showing | null } = Object.freeze({ current: null })

const MAX_QUEUE_AGE_MS = 30_000
const MAX_QUEUE = 4

interface Queued {
  readonly def: OverlayDef
  readonly queuedAt: number
}

export class OverlayBus {
  private snapshot: { readonly current: Showing | null } = IDLE
  private readonly listeners = new Set<() => void>()
  private readonly queue: Queued[] = []
  private readonly lastShownAt = new Map<string, number>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private nextKey = 1
  private level: OverlayLevel = 'all'

  setLevel(level: OverlayLevel): void {
    this.level = level
    if (level === 'off') {
      this.queue.length = 0
      this.finish()
    }
  }

  /** Offer an overlay; `force` skips the level filter and cooldown (previews). */
  show(def: OverlayDef, force = false): void {
    if (!force) {
      if (this.level === 'off') return
      if (this.level === 'rare-only' && !def.rare) return
    }

    const now = Date.now()
    const last = this.lastShownAt.get(def.id)
    if (!force && last !== undefined && now - last < def.cooldownMs) return
    // Cooldown counts from the offer, not the display, so a burst of the same
    // trigger collapses into one showing.
    this.lastShownAt.set(def.id, now)

    if (force || this.snapshot.current === null) {
      this.present(def)
      return
    }
    if (this.queue.length >= MAX_QUEUE) return
    this.queue.push({ def, queuedAt: now })
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot = (): { readonly current: Showing | null } => this.snapshot

  dispose(): void {
    this.queue.length = 0
    this.finish()
    this.listeners.clear()
  }

  private present(def: OverlayDef): void {
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.snapshot = { current: { def, key: this.nextKey++ } }
    this.timer = setTimeout(() => {
      this.finish()
    }, def.durationMs)
    this.emit()
  }

  private finish(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    const now = Date.now()
    let next = this.queue.shift()
    while (next !== undefined && now - next.queuedAt > MAX_QUEUE_AGE_MS) {
      next = this.queue.shift()
    }
    if (next === undefined) {
      if (this.snapshot === IDLE) return
      this.snapshot = IDLE
      this.emit()
      return
    }
    this.present(next.def)
  }

  private emit(): void {
    for (const listener of this.listeners) listener()
  }
}
