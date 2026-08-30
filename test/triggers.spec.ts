/**
 * Trigger-engine checks. These drive `watchSessions` with a hand-fed session
 * list, so every edge is exercised without a model call, an API key, or a
 * running server.
 */
import { OVERLAYS, type OverlayDef } from '../src/client/overlays.ts'
import { type OverlayBus } from '../src/client/bus.ts'
import { DEFAULT_TRIGGER_OPTIONS, watchSessions } from '../src/client/triggers.ts'

let failures = 0

/** Assert and report, without stopping the remaining cases. */
function check(label: string, actual: unknown, expected: unknown): void {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a === e) {
    console.log(`  ok   ${label}`)
    return
  }
  failures++
  console.log(`  FAIL ${label}\n       erwartet ${e}\n       bekommen ${a}`)
}

/** A bus stand-in that only records what it was offered. */
function recorder(): { shown: string[]; bus: OverlayBus } {
  const shown: string[] = []
  const bus = {
    show(def: OverlayDef) {
      shown.push(def.id)
    },
  }
  return { shown, bus: bus as unknown as OverlayBus }
}

/** A session list store whose snapshot the test replaces by hand. */
function fakeList(initial: unknown) {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    store: {
      getSnapshot: () => state,
      subscribe: (fn: () => void) => {
        listeners.add(fn)
        return () => listeners.delete(fn)
      },
    },
    push(next: unknown) {
      state = next
      for (const fn of listeners) fn()
    },
  }
}

/** One session row with sensible defaults. */
function row(over: Record<string, unknown> = {}) {
  return { running: false, ...over }
}

/** Build a settled list state from id/row pairs. */
function list(...rows: [string, Record<string, unknown>][]) {
  return { ...pending(...rows), phase: 'ready' }
}

/** The same list, still arriving — no successful pull has landed yet. */
function pending(...rows: [string, Record<string, unknown>][]) {
  return {
    ids: rows.map(([id]) => id),
    byId: Object.fromEntries(rows.map(([id, r]) => [id, r])),
    phase: 'pending',
  }
}

/** The same list with the shell's selection pointed at one of its rows. */
function current(state: Record<string, unknown>, id: string) {
  return { ...state, current: id }
}

/** Wrap a `contextPressure` projection. */
function pressure(used: number, window?: number) {
  return { projectionValues: { contextPressure: { pressureTokens: used, projectedTokens: used, contextWindow: window } } }
}

console.log('trigger edges')

{
  const { shown, bus } = recorder()
  const feed = fakeList(list(['a', row({ running: true })]))
  watchSessions(feed.store as never, bus)
  check('baseline is silent', shown, [])
  feed.push(list(['a', row({ running: false })]))
  check('turn end fires TASK FELLED', shown, [OVERLAYS.turnFelled.id])
}

{
  const { shown, bus } = recorder()
  const feed = fakeList(list(['a', row({ running: false })]))
  watchSessions(feed.store as never, bus)
  feed.push(list(['a', row({ running: true })]))
  check('turn start is silent', shown, [])
}

{
  const { shown, bus } = recorder()
  const feed = fakeList(list(['a', row({ running: false })]))
  watchSessions(feed.store as never, bus, { ...DEFAULT_TRIGGER_OPTIONS, longTurnMs: 0 })
  feed.push(list(['a', row({ running: true })]))
  feed.push(list(['a', row({ running: false })]))
  check('a long turn earns the greater fanfare', shown, [OVERLAYS.greatTurnFelled.id])
}

{
  const { shown, bus } = recorder()
  const feed = fakeList(list(['a', row()]))
  watchSessions(feed.store as never, bus)
  feed.push(list(['a', row({ pendingInteraction: 'approval' })]))
  feed.push(list(['a', row({ pendingInteraction: 'approval' })]))
  check('a waiting approval fires once, not per frame', shown, [OVERLAYS.choiceAwaits.id])
}

{
  const { shown, bus } = recorder()
  const feed = fakeList(list(['a', row(pressure(1000, 10_000))]))
  watchSessions(feed.store as never, bus)
  feed.push(list(['a', row(pressure(9500, 10_000))]))
  feed.push(list(['a', row(pressure(9600, 10_000))]))
  check('crossing the fill threshold latches', shown, [OVERLAYS.contextFull.id])
  feed.push(list(['a', row(pressure(1000, 10_000))]))
  feed.push(list(['a', row(pressure(9500, 10_000))]))
  check('a refilled window may fire again', shown, [
    OVERLAYS.contextFull.id,
    OVERLAYS.memoryFaded.id,
    OVERLAYS.contextFull.id,
  ])
}

{
  const { shown, bus } = recorder()
  const feed = fakeList(list(['a', row(pressure(9000))]))
  watchSessions(feed.store as never, bus)
  feed.push(list(['a', row(pressure(9999))]))
  check('no advertised capacity means no fill overlay', shown, [])
}

{
  const { shown, bus } = recorder()
  const feed = fakeList(list(['a', row(pressure(80_000, 200_000))]))
  watchSessions(feed.store as never, bus)
  feed.push(list(['a', row(pressure(20_000, 200_000))]))
  check('a collapsing prompt reads as compaction', shown, [OVERLAYS.memoryFaded.id])
}

{
  // Booting the harness must be silent: the list arrives empty and pending,
  // then fills — even when the restored selection already points at the
  // standing blank session. Treating the empty pending snapshot as the
  // baseline made every existing session look freshly created.
  const { shown, bus } = recorder()
  const feed = fakeList(pending())
  watchSessions(feed.store as never, bus)
  feed.push(current(list(['a', row()], ['nb', row({ blank: true })]), 'nb'))
  check('starting the harness is silent', shown, [])
}

{
  // The New Session button does not reliably add a row — the host keeps one
  // blank session per workspace and the button reuses it — but it always
  // moves the selection onto a blank one.
  const { shown, bus } = recorder()
  const feed = fakeList(current(list(['a', row()], ['nb', row({ blank: true })]), 'a'))
  watchSessions(feed.store as never, bus)
  feed.push(current(list(['a', row()], ['nb', row({ blank: true })]), 'nb'))
  check('pressing New Session discovers a grace', shown, [OVERLAYS.graceDiscovered.id])
  feed.push(current(list(['a', row()], ['nb', row({ blank: true, running: true })]), 'nb'))
  check('its first prompt does not fire a second one', shown, [OVERLAYS.graceDiscovered.id])
  feed.push(current(list(['a', row()], ['nb', row({ blank: true, running: true })]), 'a'))
  check('switching back to a real session is silent', shown, [OVERLAYS.graceDiscovered.id])
}

{
  // No standing blank to reuse: the click mints a fresh blank row and selects
  // it in the same snapshot. One discovery, not two.
  const { shown, bus } = recorder()
  const feed = fakeList(current(list(['a', row()]), 'a'))
  watchSessions(feed.store as never, bus)
  feed.push(current(list(['a', row()], ['nb', row({ blank: true })]), 'nb'))
  check('minting and selecting a blank fires once', shown, [OVERLAYS.graceDiscovered.id])
}

{
  // A session appearing in the list mid-flight with a log already in it was
  // started somewhere else — another tab, the CLI — and counts just the same.
  // A blank appearing unselected is another tab's button, and stays quiet.
  const { shown, bus } = recorder()
  const feed = fakeList(list(['a', row()]))
  watchSessions(feed.store as never, bus)
  feed.push(list(['a', row()], ['b', row({ blank: true })]))
  check('another tab pressing the button is its overlay, not ours', shown, [])
  feed.push(list(['a', row()], ['b', row({ blank: true })], ['c', row()]))
  check('a session started in another tab counts too', shown, [OVERLAYS.graceDiscovered.id])
}

{
  const { shown, bus } = recorder()
  const feed = fakeList(list(['a', row()]))
  watchSessions(feed.store as never, bus)
  feed.push(list(['a', row()]))
  check('an established session never re-discovers it', shown, [])
}

console.log(failures === 0 ? '\nalle Prüfungen bestanden' : `\n${failures} fehlgeschlagen`)
process.exit(failures === 0 ? 0 : 1)
