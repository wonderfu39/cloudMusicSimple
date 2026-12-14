import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { effectScope, nextTick, ref } from 'vue'
import { useMenuMotion } from '../src/player-feedback.ts'

type Menu = 'queue' | 'quality' | undefined

function menuMotion(t: TestContext) {
  const requested = ref<Menu>()
  const native = ref(true)
  const allow = ref(true)
  const frames = new Map<number, FrameRequestCallback>()
  let id = 0
  const globals = {
    requestAnimationFrame(callback: FrameRequestCallback) {
      frames.set(++id, callback)
      return id
    },
    cancelAnimationFrame(handle: number) { frames.delete(handle) },
  }
  const previous = Object.getOwnPropertyDescriptors(globalThis)
  const scope = effectScope()
  Object.assign(globalThis, globals)
  t.after(() => {
    scope.stop()
    for (const name of Object.keys(globals)) {
      if (previous[name]) Object.defineProperty(globalThis, name, previous[name])
      else Reflect.deleteProperty(globalThis, name)
    }
  })
  return {
    ...scope.run(() => useMenuMotion(requested, native, () => allow.value))!,
    allow, native, scope, frames,
    async select(value: Menu) {
      requested.value = value
      await nextTick()
    },
    // Simulate only the frames Chromium actually paints, including a late first frame.
    draw(now: number) {
      assert.equal(frames.size, 1)
      const callbacks = [...frames.values()]
      frames.clear()
      callbacks[0](now)
    },
  }
}

test('native panel starts its clock on first paint and stays mounted until dismissal ends', async t => {
  const menu = menuMotion(t)
  await menu.select('quality')
  menu.draw(103)
  assert.equal(menu.scale.value, .14)
  menu.draw(363)
  assert.equal(menu.scale.value, 1)
  assert.equal(menu.frames.size, 0)
  await menu.select(undefined)
  menu.draw(404)
  menu.draw(568)
  assert.equal(menu.shown.value, 'quality')
  menu.draw(569)
  assert.equal(menu.shown.value, undefined)
  assert.equal(menu.frames.size, 0)
})

test('an interrupted queue reverses at its on-screen size and only travels the remaining distance', async t => {
  const menu = menuMotion(t)
  await menu.select('queue')
  menu.draw(0)
  menu.draw(44)
  const opening = menu.scale.value
  assert.ok(opening > .14 && opening < 1)
  await menu.select(undefined)
  menu.draw(48)
  assert.equal(menu.scale.value, opening)
  menu.draw(88)
  const closing = menu.scale.value
  assert.ok(closing < opening && closing > .14)
  await menu.select('queue')
  menu.draw(96)
  assert.equal(menu.scale.value, closing)
  menu.draw(300)
  assert.equal(menu.shown.value, 'queue')
  assert.equal(menu.scale.value, 1)
  assert.equal(menu.frames.size, 0)
})

test('same-frame dismissal, reduced motion, native fallback and disposal leave no stale animation frame', async t => {
  const menu = menuMotion(t)
  await menu.select('queue')
  await menu.select(undefined)
  assert.equal(menu.shown.value, undefined)
  assert.equal(menu.frames.size, 0)
  menu.allow.value = false
  await menu.select('quality')
  assert.equal(menu.shown.value, 'quality')
  assert.equal(menu.scale.value, 1)
  assert.equal(menu.frames.size, 0)
  menu.allow.value = true
  await menu.select('queue')
  menu.draw(10)
  menu.native.value = false
  await nextTick()
  assert.equal(menu.shown.value, 'queue')
  assert.equal(menu.scale.value, 1)
  assert.equal(menu.frames.size, 0)
  menu.native.value = true
  await menu.select(undefined)
  assert.equal(menu.frames.size, 1)
  menu.scope.stop()
  assert.equal(menu.frames.size, 0)
})
