import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { dots, formatCountdown, formatReset } from '../hooks/register'

const T0 = Date.parse('2026-12-01T10:00:00Z')

const USAGE = {
  input_tokens: 10,
  output_tokens: 200,
  cache_read_input_tokens: 5000,
  cache_creation_input_tokens: 300,
  ephemeral_5m_input_tokens: 0,
  ephemeral_1h_input_tokens: 300,
  model: 'claude-opus-5-5',
}

const BAND = {
  plugin: 'turn-pulse',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

test('formatos', () => {
  expect(formatCountdown(58 * 60_000 + 17_000)).toBe('58:17')
  expect(formatCountdown(3_600_000)).toBe('60:00')
  expect(formatCountdown(-5)).toBe('00:00')
  expect(formatReset((22 * 60 + 35) * 60_000)).toBe('22h 35m')
  expect(formatReset(12 * 60_000)).toBe('12m')
  expect(dots(77)).toEqual(['●●●●●●●●', '••'])
})

function engine(on: On) {
  const clock = mock.clock(on, { now: T0 })
  on('session.usage', () => ({
    value: {
      startedAt: T0,
      context: { tokens: 26_000, window: 200_000, percent: 13 },
      rateLimits: [
        { kind: 'seven_day', percentUsed: 12, resetsAt: new Date(T0 + (22 * 60 + 35) * 60_000).toISOString() },
        { kind: 'five_hour', percentUsed: 77, resetsAt: new Date(T0 + (3 * 60 + 45) * 60_000).toISOString() },
      ],
    },
  }))
  on('command.register', () => ({ value: { command: 'turn-pulse' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  // El "modelo": el primer trozo llega, pasan 2 s, y termina con 200 tokens → 100 tok/s.
  on('turn.step', async function* (_, e) {
    yield { kind: 'text', index: 0, text: 'hola' } as const
    await clock.sleep(2000)
    return { turnId: e.turnId, index: e.index, answer: 'hola', toolUses: [], stopReason: 'end_turn', usage: USAGE } as const
  })
  // Lo que el motor dibuja en la banda cuando el mod se la cede (una encuesta).
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>encuesta</Text>
  })
  return clock
}

test('un turno llena todos los campos, en cada superficie', async ($, on) => {
  const clock = engine(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await $.turn.start({ text: 'hola', turnId: 't1' })
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'opus', messageCount: 1 })
  const reading = (async () => { for await (const _ of stream); return stream.result })()
  await clock.advance(2000)
  await reading
  await $.turn.complete({ answer: 'hola', durationMs: 2000, isAborted: false, turnId: 't1', reason: 'answer', usage: USAGE })

  const desktop = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const text = async (re: RegExp) => (await desktop.find({ type: 'Text', text: re }))?.text
  expect(await text(/^Turno/)).toBe('Turno 1')
  expect(await text(/tok\/s/)).toBe('100 tok/s')
  expect(await text(/^7D/)).toBe('7D ●•••••••••')
  expect(await text(/^12%/)).toBe('12% · 22h 35m')
  expect(await text(/^77%/)).toBe('77% · 3h 45m')
  expect(await text(/CALIENTE/)).toBe('CALIENTE 60:00 ✓')
  expect(await text(/^caché/)).toBe('caché 1h')
  expect(await text(/^ctx/)).toBe('ctx 13%')
  await desktop.unmount()

  // El terminal ancho dibuja el mismo panel; el móvil, una sola línea.
  const terminal = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await terminal.find({ type: 'Text', text: /CALIENTE/ }))?.text).toBe('CALIENTE 60:00 ✓')
  await terminal.unmount()

  const mobile = await $.ui.mount({ ...BAND, surface: 'mobile' })
  expect((await mobile.find({ type: 'Text' }))?.text).toContain('Turno 1 · 100 tok/s · 7D 12% · 5H 77% · CALIENTE')
  await mobile.unmount()

  // Con una encuesta en la banda, el mod se aparta.
  const survey = await $.ui.mount({ ...BAND, surface: 'desktop', props: { ...BAND.props, hasSurvey: true } })
  expect((await survey.find({ type: 'Text' }))?.text).toBe('encuesta')
  await survey.unmount()

  // Pasada la hora sin peticiones, la caché se enfría.
  await clock.advance(61 * 60_000)
  const later = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await later.find({ type: 'Text', text: /FRÍA/ }))?.text).toBe('FRÍA ✓')
  await later.unmount()

  const out = await $.command.run({
    command: 'turn-pulse',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 100 },
  })
  expect(JSON.stringify(out)).toContain('turn.start')
})
