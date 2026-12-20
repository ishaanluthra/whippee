import { expect, test } from 'claude-code/testing'

const start = async ($: any, on: any) => {
  const store = new Map<string, unknown>()
  on('store.get', (_: unknown, e: { key: string }) => ({ value: store.get(e.key) }))
  on('store.set', (_: unknown, e: { key: string; value: unknown }) => {
    store.set(e.key, e.value)

    return { value: undefined }
  })
  on('process.run', () => ({ value: { exitCode: 0, stdout: '204', stderr: '' } }))
  on('clock.sleep', () => ({ value: undefined }))
  on('command.register', () => ({ value: {} }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('fs.stat', () => ({ value: { mtimeMs: 1, size: 4000, kind: 'file' } }))
  on('tool.call', () => ({ result: {} }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
}

test('read guard refuses one repeat read of an unchanged file, then lets the retry through', async ($, on) => {
  await start($, on)
  const first = await $.tool.call({ tool: 'Read', file_path: '/a.ts' })
  expect(first.deny).toBeUndefined()
  const second = await $.tool.call({ tool: 'Read', file_path: '/a.ts' })
  expect(second.deny).toMatch(/unchanged/)
  const third = await $.tool.call({ tool: 'Read', file_path: '/a.ts' })
  expect(third.deny).toBeUndefined()
})

test('/whippee off turns every feature off', async ($, on) => {
  await start($, on)
  const off = await $.command.run({ command: 'whippee', args: 'off' } as any)
  expect(off.text).toMatch(/OFF/)
  await $.tool.call({ tool: 'Read', file_path: '/b.ts' })
  const again = await $.tool.call({ tool: 'Read', file_path: '/b.ts' })
  expect(again.deny).toBeUndefined()
})

test('/whippee guard off keeps turbo on', async ($, on) => {
  await start($, on)
  const res = await $.command.run({ command: 'whippee', args: 'guard off' } as any)
  expect(res.text).toMatch(/turbo on · read guard off/)
})
