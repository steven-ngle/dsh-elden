import { OVERLAYS } from './overlays.ts'
import { type OverlayBus } from './bus.ts'

interface ContextPressure {
  readonly pressureTokens?: number
  readonly projectedTokens?: number
  readonly contextWindow?: number
}

interface SessionRow {
  readonly running: boolean
  readonly pendingInteraction?: string
  /** True while the session has no log yet (a fresh "New Session"). */
  readonly blank: boolean
  readonly projectionValues?: { readonly contextPressure?: ContextPressure | null }
}

interface ListState {
  readonly ids: readonly string[]
  readonly byId: Readonly<Record<string, SessionRow>>
  /** Which session the shell is currently showing. */
  readonly current?: string
  /** `pending` until the first pull lands — an empty pending list means "nothing arrived yet". */
  readonly phase?: 'pending' | 'ready'
}

interface Observable<T> {
  getSnapshot(): T
  subscribe(fn: () => void): () => void
}

export interface TriggerOptions {
  /** Fraction of the context window that counts as full. */
  contextThreshold: number
  /** How far the fill must drop before CONTEXT WINDOW FULL may fire again. */
  contextHysteresis: number
  /** A turn at least this long gets GREAT TASK FELLED instead. */
  longTurnMs: number
  /** Relative drop in prompt size that reads as a compaction. */
  compactionDropRatio: number
}

export const DEFAULT_TRIGGER_OPTIONS: TriggerOptions = {
  contextThreshold: 0.9,
  contextHysteresis: 0.1,
  longTurnMs: 90_000,
  compactionDropRatio: 0.25,
}

interface Tracked {
  running: boolean
  runningSince: number | undefined
  pending: boolean
  /** Latched so a fill hovering at the threshold fires once, not every update. */
  contextLatched: boolean
  pressureTokens: number | undefined
}

// Fill fraction of the context window, or undefined while there is no usage
// report or no known capacity. Absent is not zero — otherwise every fresh
// session would count as 0 % full.
function fillRatio(row: SessionRow): number | undefined {
  const pressure = row.projectionValues?.contextPressure
  if (!pressure) return undefined
  const { contextWindow } = pressure
  if (contextWindow === undefined || contextWindow <= 0) return undefined
  const used = pressure.projectedTokens ?? pressure.pressureTokens
  if (used === undefined) return undefined
  return used / contextWindow
}

export function watchSessions(
  sessions: Observable<ListState>,
  bus: OverlayBus,
  options: TriggerOptions = DEFAULT_TRIGGER_OPTIONS,
): () => void {
  const tracked = new Map<string, Tracked>()
  // Never fire for the state that was already there when the page loaded, and
  // don't take the baseline before the list has actually arrived (phase
  // 'pending' means the empty list is just "nothing loaded yet").
  let baselineTaken = false
  let lastCurrent: string | undefined

  const sample = (): void => {
    const state = sessions.getSnapshot()
    const now = Date.now()
    const live = new Set<string>()

    for (const id of state.ids) {
      const row = state.byId[id]
      if (row === undefined) continue
      live.add(id)

      const ratio = fillRatio(row)
      const pressureTokens = row.projectionValues?.contextPressure?.pressureTokens
      const previous = tracked.get(id)

      if (previous === undefined) {
        tracked.set(id, {
          running: row.running,
          runningSince: row.running ? now : undefined,
          pending: row.pendingInteraction !== undefined,
          contextLatched: ratio !== undefined && ratio >= options.contextThreshold,
          pressureTokens,
        })
        // A non-blank id appearing mid-flight is a session started elsewhere
        // (another tab, the CLI). Blank ones are handled by the selection
        // edge below instead.
        if (baselineTaken && !row.blank) bus.show(OVERLAYS.graceDiscovered)
        continue
      }

      if (baselineTaken) {
        emitEdges(row, previous, ratio, pressureTokens, now, bus, options)
      }

      previous.running = row.running
      previous.runningSince = row.running ? (previous.runningSince ?? now) : undefined
      previous.pending = row.pendingInteraction !== undefined
      if (ratio !== undefined) {
        if (ratio >= options.contextThreshold) previous.contextLatched = true
        else if (ratio < options.contextThreshold - options.contextHysteresis) {
          previous.contextLatched = false
        }
      }
      if (pressureTokens !== undefined) previous.pressureTokens = pressureTokens
    }

    for (const id of tracked.keys()) {
      if (!live.has(id)) tracked.delete(id)
    }
    // The New Session button / the "+". Clicking it does not reliably add a
    // row (the host reuses one blank session per workspace), but it always
    // moves the selection onto a blank one — that edge is the click.
    if (
      baselineTaken &&
      state.current !== lastCurrent &&
      state.current !== undefined &&
      state.byId[state.current]?.blank === true
    ) {
      bus.show(OVERLAYS.graceDiscovered)
    }
    lastCurrent = state.current
    // `phase` is absent in tests; there the first snapshot is the baseline.
    if (state.phase === undefined || state.phase === 'ready') baselineTaken = true
  }

  sample()
  return sessions.subscribe(sample)
}

function emitEdges(
  row: SessionRow,
  previous: Tracked,
  ratio: number | undefined,
  pressureTokens: number | undefined,
  now: number,
  bus: OverlayBus,
  options: TriggerOptions,
): void {
  if (previous.running && !row.running) {
    const started = previous.runningSince
    const long = started !== undefined && now - started >= options.longTurnMs
    bus.show(long ? OVERLAYS.greatTurnFelled : OVERLAYS.turnFelled)
  }

  if (!previous.pending && row.pendingInteraction !== undefined) {
    bus.show(OVERLAYS.choiceAwaits)
  }

  if (ratio !== undefined && !previous.contextLatched && ratio >= options.contextThreshold) {
    bus.show(OVERLAYS.contextFull)
  }

  // Prompt size dropped sharply — most likely a compaction. There is no real
  // compaction event in the client mirror, so this is a proxy.
  const before = previous.pressureTokens
  if (
    before !== undefined &&
    before > 0 &&
    pressureTokens !== undefined &&
    pressureTokens < before * (1 - options.compactionDropRatio)
  ) {
    bus.show(OVERLAYS.memoryFaded)
  }
}
