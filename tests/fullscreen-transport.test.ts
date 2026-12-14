import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { effectScope, nextTick, ref } from 'vue'
import { useFullscreenTransport } from '../src/fullscreen-transport.ts'

function fullscreen(t: TestContext, animate = false) {
  // Timers and the animation clock must advance together, including after a late pointer event.
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  t.mock.method(performance, 'now', () => Date.now())
  const host = Object.assign(new EventTarget(), { setTimeout, clearTimeout })
  const page = { activeElement: null as null | { matches(): boolean } }
  const globals = {
    window: host, document: page,
    requestAnimationFrame: (callback: FrameRequestCallback) => setTimeout(() => callback(performance.now()), 16),
    cancelAnimationFrame: clearTimeout,
  }
  const scope = effectScope()
  const enabled = ref(true)
  const previous = Object.getOwnPropertyDescriptors(globalThis)
  Object.assign(globalThis, globals)
  t.after(() => {
    scope.stop()
    for (const name of Object.keys(globals)) {
      if (previous[name]) Object.defineProperty(globalThis, name, previous[name])
      else Reflect.deleteProperty(globalThis, name)
    }
  })
  return {
    ...scope.run(() => useFullscreenTransport(enabled, () => animate))!,
    host, page, enabled, scope,
    async advance(ms: number) {
      await nextTick()
      t.mock.timers.tick(ms)
      await nextTick()
    },
  }
}

test('idle controls wait for the last interaction and stay visible for focus, hover and menus', async t => {
  const player = fullscreen(t)
  await player.advance(3200)
  player.host.dispatchEvent(new Event('wheel'))
  await player.advance(3399)
  assert.equal(player.resting.value, false)
  await player.advance(1)
  assert.equal(player.opacity.value, 0)
  player.page.activeElement = { matches: () => true }
  player.host.dispatchEvent(new Event('focusin'))
  await player.advance(4000)
  assert.equal(player.opacity.value, 1)
  player.page.activeElement = null
  player.over.value = true
  await player.advance(4000)
  assert.equal(player.resting.value, false)
  player.over.value = false
  await player.advance(3400)
  assert.equal(player.resting.value, true)
  player.enabled.value = false
  await player.advance(4000)
  assert.equal(player.opacity.value, 1)
})

test('pausing during the full-screen fade cancels pending frames and teardown removes the idle timer', async t => {
  const player = fullscreen(t, true)
  await player.advance(3400)
  await player.advance(110)
  assert.ok(player.opacity.value > 0 && player.opacity.value < 1)
  player.enabled.value = false
  await player.advance(300)
  assert.equal(player.opacity.value, 1)
  player.enabled.value = true
  await player.advance(3200)
  player.scope.stop()
  await player.advance(5000)
  assert.equal(player.resting.value, false)
})
