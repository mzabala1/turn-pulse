export type PulseLimit = {
  /** `five_hour`, `seven_day` u otra ventana. */
  kind: string
  percentUsed: number
  /** Cuándo se reinicia la ventana (ms epoch), si se sabe. */
  resetsAt: number | null
}

export type PulseStats = {
  /** Turnos del hilo principal desde el inicio (o el último /clear). */
  turn: number
  /** Tokens de salida por segundo del último turno, o null si aún no hay. */
  tokPerSec: number | null
  /** Cuándo terminó la última petición del hilo principal (ms epoch). */
  lastRequestAt: number | null
  /** TTL de la caché del prompt en ms (5 min o 1 h), o null si no se sabe. */
  ttlMs: number | null
  /** Si la última petición leyó de la caché. */
  lastHit: boolean | null
  /** % del contexto usado, o null antes de la primera respuesta. */
  contextPercent: number | null
  /** Ventanas de límite de uso (5H, 7D) de la última respuesta. */
  limits: PulseLimit[]
  /** Cuántas veces ha visto el mod cada evento (diagnóstico para /turn-pulse). */
  seen: Record<string, number>
}

declare module 'claude-code' {
  interface PluginState {
    'turn-pulse': { stats: Shaped<PulseStats>; now: number }
  }
}
