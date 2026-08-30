import css from './overlay.css'
import { fontFace } from './font.ts'
import { OverlayBus } from './bus.ts'
import { createOverlay } from './Overlay.tsx'
import { OVERLAYS, type OverlayLevel } from './overlays.ts'
import { DEFAULT_TRIGGER_OPTIONS, type TriggerOptions, watchSessions } from './triggers.ts'

const PLUGIN_ID = 'dsh-elden'

// Declared instead of imported so the bundle needs no harness packages.
interface EldenContext {
  effect(setup: () => (() => void) | void, label?: string): void
  slots: {
    inject(name: string, callback: () => () => void): void
    register(spec: Record<string, unknown>, component: unknown): () => void
  }
  sessions: {
    list: { getSnapshot(): never; subscribe(fn: () => void): () => void }
  }
}

// The `__dshElden` console handle for testing overlays on purpose.
export interface EldenDebugApi {
  /** Show one overlay now, ignoring level filter and cooldown. */
  preview(id: string): void
  /** Play the whole catalogue back to back; returns a stop function. */
  previewAll(gapMs?: number): () => void
  /** The ids `preview` accepts, with text and duration. */
  ids(): { id: string; text: string; durationMs: number; rare: boolean }[]
  /** Switch how much of the catalogue is allowed through. */
  level(level: OverlayLevel): void
  /** Read or adjust the live trigger thresholds (not persisted). */
  options(patch?: Partial<TriggerOptions>): TriggerOptions
  /** The raw session-list snapshot the triggers are diffing. */
  sessions(): unknown
}

declare global {
  // eslint-disable-next-line no-var
  var __dshElden: EldenDebugApi | undefined
}

export const inject = ['slots', 'sessions']

export function apply(ctx: EldenContext): void {
  installStyles(ctx)

  const bus = new OverlayBus()
  ctx.effect(() => () => {
    bus.dispose()
  }, 'elden: overlay queue')

  // Mutable on purpose: the debug handle patches these in place.
  const options: TriggerOptions = { ...DEFAULT_TRIGGER_OPTIONS }
  ctx.effect(
    () => watchSessions(ctx.sessions.list as never, bus, options),
    'elden: session triggers',
  )

  const EldenOverlay = createOverlay(bus)
  ctx.slots.inject('shell.overlay', () =>
    ctx.slots.register({ name: 'shell.overlay', id: 'elden', order: 100 }, EldenOverlay),
  )

  installDebugHandle(ctx, bus, options)
}

function installDebugHandle(
  ctx: EldenContext,
  bus: OverlayBus,
  options: TriggerOptions,
): void {
  if (typeof globalThis === 'undefined') return
  ctx.effect(() => {
    const lookup = (id: string) => {
      const def = OVERLAYS[id]
      if (def === undefined) {
        throw new Error(
          `unknown overlay ${JSON.stringify(id)}; known: ${Object.keys(OVERLAYS).join(', ')}`,
        )
      }
      return def
    }

    let stopRun: (() => void) | undefined

    globalThis.__dshElden = {
      preview: (id: string) => {
        stopRun?.()
        bus.show(lookup(id), true)
      },
      previewAll: (gapMs = 400) => {
        stopRun?.()
        const ids = Object.keys(OVERLAYS)
        let timer: ReturnType<typeof setTimeout> | undefined
        let cancelled = false
        const step = (index: number): void => {
          if (cancelled || index >= ids.length) return
          const def = lookup(ids[index] as string)
          bus.show(def, true)
          timer = setTimeout(() => {
            step(index + 1)
          }, def.durationMs + gapMs)
        }
        const stop = (): void => {
          cancelled = true
          if (timer !== undefined) clearTimeout(timer)
          stopRun = undefined
        }
        stopRun = stop
        step(0)
        return stop
      },
      ids: () =>
        Object.values(OVERLAYS).map((def) => ({
          id: def.id,
          text: def.text,
          durationMs: def.durationMs,
          rare: def.rare,
        })),
      level: (level: OverlayLevel) => {
        bus.setLevel(level)
      },
      sessions: () => ctx.sessions.list.getSnapshot(),
      options: (patch?: Partial<TriggerOptions>) => {
        if (patch !== undefined) Object.assign(options, patch)
        return { ...options }
      },
    }
    return () => {
      stopRun?.()
      globalThis.__dshElden = undefined
    }
  }, 'elden: debug handle')
}

function installStyles(ctx: EldenContext): void {
  if (typeof document === 'undefined') return
  ctx.effect(() => {
    const tag = document.createElement('style')
    tag.dataset['plugin'] = PLUGIN_ID
    tag.dataset['pluginCss'] = `${PLUGIN_ID}/overlay.css`
    tag.textContent = `${fontFace}\n${css}`
    document.head.appendChild(tag)
    // Start decoding the font now, so the first overlay does not paint blank.
    void document.fonts.load('500 1em "Cormorant Subset"')
    return () => {
      tag.remove()
    }
  }, 'elden: overlay stylesheet')
}
