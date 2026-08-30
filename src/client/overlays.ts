export type OverlayTone = 'death' | 'triumph' | 'grace'

export interface OverlayDef {
  readonly id: string
  readonly text: string
  readonly tone: OverlayTone
  /** How long the overlay stays up, fades included. */
  readonly durationMs: number
  /** Minimum gap before the same overlay may appear again. */
  readonly cooldownMs: number
  /** `rare-only` mode keeps these and drops everything else. */
  readonly rare: boolean
}

export type OverlayLevel = 'all' | 'rare-only' | 'off'

export const OVERLAYS: Readonly<Record<string, OverlayDef>> = {
  contextFull: {
    id: 'contextFull',
    text: 'CONTEXT WINDOW FULL',
    tone: 'death',
    durationMs: 4200,
    cooldownMs: 120_000,
    rare: true,
  },
  memoryFaded: {
    id: 'memoryFaded',
    text: 'MEMORY FADED',
    tone: 'death',
    durationMs: 3800,
    cooldownMs: 60_000,
    rare: true,
  },
  turnFelled: {
    id: 'turnFelled',
    text: 'TASK FELLED',
    tone: 'triumph',
    durationMs: 2600,
    cooldownMs: 8_000,
    rare: false,
  },
  greatTurnFelled: {
    id: 'greatTurnFelled',
    text: 'GREAT TASK FELLED',
    tone: 'triumph',
    durationMs: 3600,
    cooldownMs: 20_000,
    rare: true,
  },
  choiceAwaits: {
    id: 'choiceAwaits',
    text: 'A CHOICE AWAITS',
    tone: 'grace',
    durationMs: 2400,
    cooldownMs: 15_000,
    rare: false,
  },
  graceDiscovered: {
    id: 'graceDiscovered',
    text: 'LOST SESSION DISCOVERED',
    tone: 'grace',
    durationMs: 3200,
    cooldownMs: 30_000,
    rare: true,
  },
} as const
