import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { effectScope, nextTick, ref } from 'vue'
import { useArtworkLayers } from '../src/artwork-layers.ts'

function artwork(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const scope = effectScope()
  const src = ref('a')
  const layers = scope.run(() => useArtworkLayers(() => src.value, 220, 360))!
  t.after(() => scope.stop())
  return {
    ...layers,
    dispose: () => scope.stop(),
    async select(url: string) {
      src.value = url
      await nextTick()
    },
    load(url: string, decode = Promise.resolve(), isConnected = true) {
      const currentTarget = { getAttribute: () => url, isConnected, decode: () => decode }
      return layers.loaded({ currentTarget } as unknown as Event)
    },
  }
}

test('an interrupted decode never replaces the current cover, including on a same-URL retry', async t => {
  const art = artwork(t)
  await art.load('a')
  await art.select('b')
  const delayed = Promise.withResolvers<void>()
  const stale = art.load('b', delayed.promise)
  t.mock.timers.tick(240)
  assert.equal(art.current.value, 'a')
  await art.select('c')
  await art.load('c')
  delayed.resolve()
  await stale
  assert.equal(art.current.value, 'c')
  await art.select('b')
  await art.load('b', Promise.resolve(), false)
  assert.equal(art.current.value, 'c')
  await art.load('b')
  assert.equal(art.current.value, 'b')
  t.mock.timers.tick(300)
  assert.deepEqual(art.urls.value, ['b'])
})

test('reversing a blend uses the same opaque base and fading front without requesting either image again', async t => {
  const art = artwork(t)
  await art.load('a')
  await art.select('b')
  await art.load('b')
  for (const next of ['a', 'b', 'a']) {
    t.mock.timers.tick(80)
    await art.select(next)
    assert.equal(art.current.value, next)
    assert.deepEqual(art.underlay.value, next === 'a' ? [] : ['a'])
    assert.deepEqual(art.urls.value, ['a', 'b'])
  }
  t.mock.timers.tick(300)
  assert.deepEqual(art.urls.value, ['a'])
})

test('consecutive slow covers have one bounded grace period and recover from timeouts and failures', async t => {
  const art = artwork(t)
  await art.load('a')
  await art.select('b')
  t.mock.timers.tick(250)
  await art.select('c')
  t.mock.timers.tick(109)
  assert.equal(art.current.value, 'a')
  t.mock.timers.tick(1)
  assert.equal(art.current.value, '')
  t.mock.timers.tick(300)
  assert.deepEqual(art.urls.value, ['c'])
  await art.load('c')
  assert.equal(art.current.value, 'c')
  await art.select('d')
  art.failed()
  assert.equal(art.current.value, '')
  await art.select('c')
  assert.equal(art.current.value, 'c')
  await art.select('')
  t.mock.timers.tick(300)
  assert.deepEqual(art.urls.value, [])
})

test('a third cover never resurrects a fading layer after a reversal', async t => {
  const art = artwork(t)
  await art.load('a')
  await art.select('b')
  await art.load('b')
  t.mock.timers.tick(80)
  await art.select('a')
  t.mock.timers.tick(70)
  await art.select('c')
  await art.load('c')
  assert.deepEqual(art.underlay.value, ['a'])
  assert.equal(art.current.value, 'c')
  t.mock.timers.tick(300)
  assert.deepEqual(art.underlay.value, [])
  assert.deepEqual(art.urls.value, ['c'])
})

test('a decode finishing after Back cannot restart a disposed blend in the moving frame', async t => {
  const art = artwork(t)
  const pending = Promise.withResolvers<void>()
  const loaded = art.load('a', pending.promise)
  art.dispose()
  pending.resolve()
  await loaded
  assert.equal(art.current.value, '')
})

test('interrupting a blend retains the opaque base, bounds live layers and coalesces a burst to its last cover', async t => {
  const art = artwork(t)
  await art.load('a')
  await art.select('b')
  await art.load('b')
  t.mock.timers.tick(75)
  await art.select('c')
  await art.load('c')
  assert.deepEqual(art.urls.value, ['a', 'b', 'c'])
  assert.deepEqual(art.underlay.value, ['a', 'b'])
  for (let index = 1; index <= 20; index++) {
    const next = String(index)
    await art.select(next)
    await art.load(next)
    assert.ok(art.urls.value.length <= 4)
    t.mock.timers.tick(10)
  }
  t.mock.timers.tick(60)
  assert.equal(art.current.value, '20')
  assert.deepEqual(art.urls.value, ['c', '20'])
  t.mock.timers.tick(300)
  assert.deepEqual(art.urls.value, ['20'])
})
