export type PulseLimit = {
  /** `five_hour`, `seven_day` or another window. */
  kind: string
  percentUsed: number
  /** When the window resets (ms epoch), if known. */
  resetsAt: number | null
}

export type PulseStats = {
  /** Main-thread turns since the session started (or the last /clear). */
  turn: number
  /** Output tokens per second of the latest turn, or null if none yet. */
  tokPerSec: number | null
  /** When the latest main-thread request finished (ms epoch). */
  lastRequestAt: number | null
  /** Prompt cache TTL in ms (5 min or 1 h), or null if unknown. */
  ttlMs: number | null
  /** Whether the latest request read from the cache. */
  lastHit: boolean | null
  /** % of context used, or null before the first response. */
  contextPercent: number | null
  /** Usage-limit windows (5H, 7D) from the latest response. */
  limits: PulseLimit[]
  /** How many times the mod has seen each event (diagnostics for /turn-pulse). */
  seen: Record<string, number>
}

declare module 'claude-code' {
  interface PluginState {
    'turn-pulse': { stats: Shaped<PulseStats>; now: number }
  }
}
