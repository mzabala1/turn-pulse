import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, TurnStepChunk, TurnUsage } from 'claude-code'

import type { PulseStats } from '../types'

const FIVE_MIN = 5 * 60_000
const ONE_HOUR = 60 * 60_000

const EMPTY: PulseStats = {
  turn: 0,
  tokPerSec: null,
  lastRequestAt: null,
  ttlMs: null,
  lastHit: null,
  contextPercent: null,
}

// Cambia la etiqueta si cambian los campos: rechaza lo que guardó una versión anterior.
const stats = atom({ plugin: 'turn-pulse', key: 'stats' } as const, EMPTY, {
  shape: 'stats-1',
})

// Acumulado del turno en curso para tok/s (solo vive en el módulo).
let turnOutput = 0
let turnStreamMs = 0
let lastText: string | undefined

const pad = (n: number) => String(n).padStart(2, '0')

export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`
}

const ttlLabel = (ttl: number | null) =>
  ttl === null ? '?' : ttl >= ONE_HOUR ? '1h' : '5m'

export function formatLine(s: PulseStats, now: number): string {
  const parts: string[] = [`Turno ${s.turn}`]

  parts.push(s.tokPerSec === null ? '– tok/s' : `${Math.round(s.tokPerSec)} tok/s`)

  if (s.lastRequestAt === null) {
    parts.push('○ caché fría')
  } else {
    const ttl = s.ttlMs ?? FIVE_MIN
    const left = s.lastRequestAt + ttl - now
    const hit = s.lastHit === null ? '' : s.lastHit ? ' ✓' : ' ✗'
    parts.push(
      left > 0
        ? `● CALIENTE ${formatCountdown(left)}${hit} (TTL ${ttlLabel(s.ttlMs)})`
        : `○ FRÍA${hit} (TTL ${ttlLabel(s.ttlMs)})`,
    )
  }

  parts.push(s.contextPercent === null ? 'ctx –' : `ctx ${Math.round(s.contextPercent)}%`)

  return parts.join('  ·  ')
}

/** TTL de la última escritura en caché; si no escribió nada, se mantiene el anterior. */
export function ttlFrom(usage: TurnUsage, previous: number | null): number | null {
  const h1 = usage.ephemeral_1h_input_tokens ?? 0
  const m5 = usage.ephemeral_5m_input_tokens ?? 0
  if (h1 > 0) return ONE_HOUR
  if (m5 > 0) return FIVE_MIN
  if (usage.cache_creation_input_tokens > 0 && previous === null) return FIVE_MIN
  return previous
}

async function paint($: EngineInterface) {
  const text = formatLine(await read($, stats), await $.clock.now())
  if (text !== lastText) {
    lastText = text
    $.ui.status(text)
  }
}

async function refreshContext($: EngineInterface) {
  const { context } = await $.session.usage()
  await update($, stats, s => ({ ...s, contextPercent: context.percent ?? s.contextPercent }))
}

const isContent = (c: TurnStepChunk) => c.kind !== 'engine' && c.kind !== 'stop'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await refreshContext($)
    await paint($)
    $.clock.every(1000, () => void paint($))
    return result
  })

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') {
      await update($, stats, () => EMPTY)
      turnOutput = 0
      turnStreamMs = 0
      await paint($)
    }
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      turnOutput = 0
      turnStreamMs = 0
      await update($, stats, s => ({ ...s, turn: s.turn + 1 }))
      await paint($)
    }
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined) return yield* next(e)

    const stream = next(e)
    let firstAt: number | undefined
    let step = await stream.next()
    while (!step.done) {
      if (firstAt === undefined && isContent(step.value)) firstAt = await $.clock.now()
      yield step.value
      step = await stream.next()
    }
    const result = step.value
    const endAt = await $.clock.now()
    const usage = result.usage

    if (usage) {
      if (firstAt !== undefined && endAt - firstAt > 50) {
        turnOutput += usage.output_tokens
        turnStreamMs += endAt - firstAt
      }
      const rate = turnStreamMs > 0 ? (turnOutput * 1000) / turnStreamMs : null
      await update($, stats, s => ({
        ...s,
        tokPerSec: rate ?? s.tokPerSec,
        lastRequestAt: endAt,
        ttlMs: ttlFrom(usage, s.ttlMs),
        lastHit: usage.cache_read_input_tokens > 0,
      }))
      await refreshContext($)
      await paint($)
    }

    return result
  })
}
