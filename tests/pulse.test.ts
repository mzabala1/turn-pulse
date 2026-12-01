import { expect, mock, test } from 'claude-code/testing'

import { formatCountdown } from '../hooks/register'

const USAGE = {
  input_tokens: 10,
  output_tokens: 200,
  cache_read_input_tokens: 5000,
  cache_creation_input_tokens: 300,
  ephemeral_5m_input_tokens: 0,
  ephemeral_1h_input_tokens: 300,
  model: 'claude-opus-5-5',
}

test('cuenta atrás', () => {
  expect(formatCountdown(58 * 60_000 + 17_000)).toBe('58:17')
  expect(formatCountdown(3_600_000)).toBe('60:00')
  expect(formatCountdown(-5)).toBe('00:00')
})

test('turno, tok/s, caché caliente con TTL 1h y contexto', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  const lines: (string | undefined)[] = []
  on('ui.status', (_, e) => {
    lines.push(e.text)
    return { value: undefined }
  })
  on('session.usage', () => ({
    value: { startedAt: 0, context: { tokens: 26_000, window: 200_000, percent: 13 }, rateLimits: [] },
  }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  // El "modelo": el primer trozo llega, pasan 2 s, y termina con 200 tokens → 100 tok/s.
  on('turn.step', async function* (_, e) {
    yield { kind: 'text', index: 0, text: 'hola' } as const
    await clock.sleep(2000)
    return { turnId: e.turnId, index: e.index, answer: 'hola', toolUses: [], stopReason: 'end_turn', usage: USAGE } as const
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(lines.at(-1)).toContain('Turno 0')
  expect(lines.at(-1)).toContain('fría')

  await $.turn.start({ text: 'hola', turnId: 't1' })
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'opus', messageCount: 1 })
  const reading = (async () => { for await (const _ of stream); return stream.result })()
  await clock.advance(2000)
  await reading

  const line = lines.at(-1) ?? ''
  expect(line).toContain('Turno 1')
  expect(line).toContain('100 tok/s')
  expect(line).toContain('CALIENTE 60:00 ✓ (TTL 1h)')
  expect(line).toContain('ctx 13%')

  await clock.advance(61 * 60_000)
  expect(lines.at(-1)).toContain('FRÍA ✓ (TTL 1h)')
})
