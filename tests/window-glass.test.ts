import assert from 'node:assert/strict'
import { test } from 'node:test'
import { windowGlass, type MacToolbar } from '../electron/window-glass.ts'
import type { GlassLayout } from '../shared/window-glass.ts'

const layout: GlassLayout = {
  viewportWidth: 1280, viewportHeight: 720, veil: 0.2, wallpaper: '/api/background?v=1',
  regions: [{ id: 'search', x: 240, y: 8, width: 430, height: 36, radius: 18, dark: false }],
}

function harness(load: () => Promise<Buffer | null>, alive = () => true) {
  const calls: Parameters<MacToolbar['setGlass']>[] = []
  const toolbar: MacToolbar = Object.assign(() => {}, {
    setGlass: (...args: Parameters<MacToolbar['setGlass']>) => { calls.push(args); return true },
  })
  return { sync: windowGlass(toolbar, Buffer.alloc(8), load, alive), calls }
}

test('Native glass scales CSS pixels once and reuses the wallpaper on layout updates', async () => {
  const data = Buffer.from('wallpaper')
  let reads = 0
  const { sync, calls } = harness(async () => { reads++; return data })
  assert.equal(await sync(layout, 1.25), true)
  assert.deepEqual(calls[0][1][0], { id: 'search', x: 300, y: 10, width: 537.5, height: 45, radius: 22.5, dark: false })
  assert.deepEqual(calls[0][2].image, data)
  await sync({ ...layout, veil: 0.5 }, 1)
  assert.equal(calls[1][2].image, undefined)
  assert.equal(reads, 1)
  await sync({ ...layout, wallpaper: '' }, 1)
  assert.equal(calls[2][2].image, null)
})

test('A late wallpaper cannot restore native panels after leaving the library or closing the window', async () => {
  const pending = Promise.withResolvers<Buffer>()
  let alive = true
  const { sync, calls } = harness(() => pending.promise, () => alive)
  const applying = sync(layout, 1)
  await sync(null, 1)
  pending.resolve(Buffer.from('stale'))
  assert.equal(await applying, false)
  assert.deepEqual(calls.map(call => call[1]), [[]])
  const closing = sync(layout, 1)
  alive = false
  assert.equal(await closing, false)
  assert.equal(calls.length, 1)
})

test('The native bridge accepts only the local background revision and distinct finite surfaces', async () => {
  let reads = 0
  const { sync, calls } = harness(async () => { reads++; return null })
  for (const invalid of [
    { ...layout, wallpaper: 'file:///invalid' },
    { ...layout, regions: [...layout.regions, ...layout.regions] },
    { ...layout, regions: [{ ...layout.regions[0], x: NaN }] },
  ]) assert.equal(await sync(invalid, 1), false)
  assert.equal(reads, 0)
  assert.ok(calls.every(call => call[1].length === 0))
})

test('The song surface can join the four shell panels and disappear independently', async () => {
  const { sync, calls } = harness(async () => null)
  const ids = ['sidebar', 'search', 'account', 'player', 'songs'] as const
  const regions = ids.map(id => ({ ...layout.regions[0], id }))
  const visible = { ...layout, wallpaper: '', regions }
  assert.equal(await sync(visible, 1), true)
  assert.deepEqual(calls[0][1].map(panel => panel.id), ids)
  assert.equal(await sync({ ...visible, regions: regions.slice(0, 4) }, 1), true)
  assert.equal(calls[1][1].some(panel => panel.id === 'songs'), false)
})

test('The native wallpaper cache accepts the encoded strong ETag from the background endpoint', async () => {
  const { sync, calls } = harness(async () => Buffer.from('wallpaper'))
  const wallpaper = '/api/background?v=' + encodeURIComponent('"' + 'ab'.repeat(32) + '"')
  assert.equal(await sync({ ...layout, wallpaper }, 1), true)
  assert.equal(calls[0][2].image?.toString(), 'wallpaper')
  assert.equal(await sync({ ...layout, wallpaper: wallpaper + '&file=other' }, 1), false)
})
