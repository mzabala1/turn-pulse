import { atom, read, update } from 'claude-code'
import type {
  EngineInterface,
  Register,
  SessionRateLimit,
  TurnStepChunk,
  TurnUsage,
} from 'claude-code'

import type { PulseLimit, PulseStats } from '../types'

const FIVE_MIN = 5 * 60_000
const ONE_HOUR = 60 * 60_000

const EMPTY: PulseStats = {
  turn: 0,
  tokPerSec: null,
  lastRequestAt: null,
  ttlMs: null,
  lastHit: null,
  contextPercent: null,
  limits: [],
  seen: {},
}

// Cambia la etiqueta si cambian los campos: rechaza lo que guardó una versión anterior.
const stats = atom({ plugin: 'turn-pulse', key: 'stats' } as const, EMPTY, { shape: 'stats-2' })
// El reloj que leen los dibujos: escribirlo cada segundo redibuja la cuenta atrás.
const clockNow = atom({ plugin: 'turn-pulse', key: 'now' } as const, 0)

// Acumulado del turno en curso para tok/s (solo vive en el módulo).
let turnOutput = 0
let turnStreamMs = 0
let turnStartedAt: number | null = null
let stepsWithUsage = 0

// ── Formato ───────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0')

/** mm:ss, con los minutos sin tope (60:00 para una hora). */
export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`
}

/** 22h 35m, 3h 45m, 12m, o 2d 4h. */
export function formatReset(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000))
  const d = Math.floor(m / 1440)
  const h = Math.floor((m % 1440) / 60)
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m % 60}m`
  return `${m}m`
}

/** Diez puntos que se llenan en pasos del 10 %. */
export function dots(percent: number): [string, string] {
  const filled = Math.max(0, Math.min(10, Math.round(percent / 10)))
  return ['●'.repeat(filled), '•'.repeat(10 - filled)]
}

const ttlLabel = (ttl: number | null) => (ttl === null ? '?' : ttl >= ONE_HOUR ? '1h' : '5m')

export type CacheView = { isWarm: boolean; left: number; hit: string; ttl: string }

export function cacheView(s: PulseStats, now: number): CacheView | null {
  if (s.lastRequestAt === null) return null
  const left = s.lastRequestAt + (s.ttlMs ?? FIVE_MIN) - now
  const hit = s.lastHit === null ? '' : s.lastHit ? '✓' : '✗'
  return { isWarm: left > 0, left, hit, ttl: ttlLabel(s.ttlMs) }
}

const limitOf = (s: PulseStats, kind: string) => s.limits.find(l => l.kind === kind)

const usageColor = (p: number) => (p >= 80 ? 'error' : p >= 50 ? 'warning' : 'success')
const contextColor = (p: number) => (p >= 85 ? 'error' : p >= 65 ? 'warning' : 'success')

/** Una sola línea, para el terminal y el móvil. */
export function formatLine(s: PulseStats, now: number): string {
  const parts: string[] = [`Turno ${s.turn}`]
  parts.push(s.tokPerSec === null ? '– tok/s' : `${Math.round(s.tokPerSec)} tok/s`)
  for (const [kind, label] of [['seven_day', '7D'], ['five_hour', '5H']] as const) {
    const l = limitOf(s, kind)
    if (l) parts.push(`${label} ${Math.round(l.percentUsed)}%`)
  }
  const c = cacheView(s, now)
  parts.push(
    c === null
      ? 'caché fría'
      : `${c.isWarm ? `CALIENTE ${formatCountdown(c.left)}` : 'FRÍA'}${c.hit ? ` ${c.hit}` : ''} (${c.ttl})`,
  )
  parts.push(s.contextPercent === null ? 'ctx –' : `ctx ${Math.round(s.contextPercent)}%`)
  return parts.join(' · ')
}

// ── Datos ─────────────────────────────────────────────────────────────────

/** TTL de la última escritura en caché; si no escribió nada, se mantiene el anterior. */
export function ttlFrom(usage: TurnUsage, previous: number | null): number | null {
  if ((usage.ephemeral_1h_input_tokens ?? 0) > 0) return ONE_HOUR
  if ((usage.ephemeral_5m_input_tokens ?? 0) > 0) return FIVE_MIN
  if (usage.cache_creation_input_tokens > 0 && previous === null) return FIVE_MIN
  return previous
}

const toLimits = (list: readonly SessionRateLimit[]): PulseLimit[] =>
  list.map(l => {
    const at = l.resetsAt === undefined ? NaN : Date.parse(l.resetsAt)
    return { kind: l.kind, percentUsed: l.percentUsed, resetsAt: Number.isNaN(at) ? null : at }
  })

const count = (s: PulseStats, event: string): Record<string, number> => ({
  ...s.seen,
  [event]: (s.seen[event] ?? 0) + 1,
})

async function refreshUsage($: EngineInterface) {
  const { context, rateLimits } = await $.session.usage()
  await update($, stats, s => ({
    ...s,
    contextPercent: context.percent ?? s.contextPercent,
    limits: rateLimits.length > 0 ? toLimits(rateLimits) : s.limits,
  }))
}

/** Registra lo que costó una respuesta: caché, TTL y momento. */
async function recordUsage($: EngineInterface, usage: TurnUsage, at: number, event: string) {
  await update($, stats, s => ({
    ...s,
    lastRequestAt: at,
    ttlMs: ttlFrom(usage, s.ttlMs),
    lastHit: usage.cache_read_input_tokens > 0,
    seen: count(s, event),
  }))
}

const isContent = (c: TurnStepChunk) => c.kind !== 'engine' && c.kind !== 'stop'

// ── Hooks ─────────────────────────────────────────────────────────────────

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    // La primera versión usaba la status line de texto: se quita, ahora dibuja la banda.
    $.ui.status(undefined)
    await update($, clockNow, () => 0)
    await refreshUsage($).catch(() => undefined)
    await $.command.register({
      name: 'turn-pulse',
      description: 'Muestra los datos de turn-pulse y los eventos que ha visto',
    })
    $.clock.every(1000, () => {
      void $.clock.now().then(now => update($, clockNow, () => now))
    })
    return result
  })

  on('command.run', { command: 'turn-pulse' }, async $ => {
    const s = await read($, stats)
    const now = await $.clock.now()
    return { text: `${formatLine(s, now)}\neventos vistos: ${JSON.stringify(s.seen)}` }
  })

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') {
      await update($, stats, () => EMPTY)
      turnOutput = 0
      turnStreamMs = 0
    }
    return next(e)
  })

  on('session.measure', async ($, e, next) => {
    await update($, stats, s => ({
      ...s,
      contextPercent: e.context.percent ?? s.contextPercent,
      limits: e.rateLimits.length > 0 ? toLimits(e.rateLimits) : s.limits,
      seen: count(s, 'session.measure'),
    }))
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      turnOutput = 0
      turnStreamMs = 0
      stepsWithUsage = 0
      turnStartedAt = await $.clock.now()
      await update($, stats, s => ({ ...s, turn: s.turn + 1, seen: count(s, 'turn.start') }))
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
      stepsWithUsage += 1
      if (firstAt !== undefined && endAt - firstAt > 50) {
        turnOutput += usage.output_tokens
        turnStreamMs += endAt - firstAt
      }
      if (turnStreamMs > 0) {
        const rate = (turnOutput * 1000) / turnStreamMs
        await update($, stats, s => ({ ...s, tokPerSec: rate }))
      }
      await recordUsage($, usage, endAt, 'turn.step')
      await refreshUsage($).catch(() => undefined)
    }

    return result
  })

  // Red de seguridad: si no se vio ningún paso con uso, el final del turno lo aporta.
  on('turn.complete', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    const result = await next(e)
    const usage = result.usage ?? e.usage
    if (usage && stepsWithUsage === 0) {
      const now = await $.clock.now()
      if (turnStartedAt !== null && now > turnStartedAt) {
        const rate = (usage.output_tokens * 1000) / (now - turnStartedAt)
        await update($, stats, s => ({ ...s, tokPerSec: rate }))
      }
      await recordUsage($, usage, now, 'turn.complete')
      await refreshUsage($).catch(() => undefined)
    } else {
      await update($, stats, s => ({ ...s, seen: count(s, 'turn.complete') }))
    }
    return result
  })

  // ── Dibujo: la banda justo encima del prompt ─────────────────────────────

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    // Una encuesta ocupa la banda: se le cede.
    if (e.props.hasSurvey) return next(e)

    const s = await read($, stats)
    const now = Math.max(await read($, clockNow), await $.clock.now())
    const { Box, Text } = $.ui.resolve(e)

    // Estrecho (móvil, terminal pequeño): una sola línea.
    if (e.surface === 'mobile' || e.props.bodyColumns < 70) {
      return (
        <Box>
          <Text dimColor>{formatLine(s, now)}</Text>
        </Box>
      )
    }

    const cache = cacheView(s, now)
    const limit = (kind: string, label: string) => {
      const l = limitOf(s, kind)
      if (!l) return null
      const [full, empty] = dots(l.percentUsed)
      const color = usageColor(l.percentUsed)
      return (
        <Box flexDirection="column">
          <Text>
            <Text dimColor>{label} </Text>
            <Text color={color}>{full}</Text>
            <Text dimColor>{empty}</Text>
          </Text>
          <Text>
            <Text color={color} weight="semibold">{`${Math.round(l.percentUsed)}%`}</Text>
            <Text dimColor>{l.resetsAt === null ? '' : ` · ${formatReset(l.resetsAt - now)}`}</Text>
          </Text>
        </Box>
      )
    }
    const ctx = s.contextPercent
    const ctxColor = ctx === null ? undefined : contextColor(ctx)
    const [ctxFull, ctxEmpty] = dots(ctx ?? 0)

    return (
      <Box flexDirection="row" columnGap={4} alignItems="center" justifyContent="space-between">
        <Box flexDirection="column">
          <Text>
            <Text dimColor>Turno </Text>
            <Text weight="semibold">{String(s.turn)}</Text>
          </Text>
          <Text weight="semibold">
            {s.tokPerSec === null ? '– tok/s' : `${Math.round(s.tokPerSec)} tok/s`}
          </Text>
        </Box>
        {limit('seven_day', '7D')}
        {limit('five_hour', '5H')}
        <Box flexGrow={1} />
        <Box flexDirection="column">
          {cache === null ? (
            <Text dimColor weight="semibold">FRÍA</Text>
          ) : (
            <Text>
              <Text color={cache.isWarm ? 'success' : 'error'} weight="semibold">
                {cache.isWarm ? 'CALIENTE ' : 'FRÍA'}
              </Text>
              <Text weight="semibold" mono>{cache.isWarm ? formatCountdown(cache.left) : ''}</Text>
              <Text color={cache.hit === '✓' ? 'success' : 'error'}>
                {cache.hit === '' ? '' : ` ${cache.hit}`}
              </Text>
            </Text>
          )}
          <Text dimColor>{`caché ${cache?.ttl ?? '?'}`}</Text>
        </Box>
        <Box flexDirection="column">
          <Text color={ctxColor} weight="semibold">
            {ctx === null ? 'ctx –' : `ctx ${Math.round(ctx)}%`}
          </Text>
          <Text>
            <Text color={ctxColor}>{ctxFull}</Text>
            <Text dimColor>{ctxEmpty}</Text>
          </Text>
        </Box>
      </Box>
    )
  })
}
