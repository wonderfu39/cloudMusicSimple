import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CoverCache } from '../src/cover-cache.ts'
import type { Song } from '../shared/music.ts'

function fixture() {
  const songs = Array.from({ length: 120 }, (_, i) => ({
    artwork: { url: 'https://p1.music.126.net/art/' + i + '.jpg' },
  } as Song))
  const images: Array<{ src: string; finish(): void; cancelled: boolean; naturalWidth: number }> = []
  const cache = new CoverCache(() => {
    const pending = Promise.withResolvers<void>()
    const image = {
      src: '', naturalWidth: 160, naturalHeight: 160, cancelled: false,
      decode() { return pending.promise },
      finish: pending.resolve,
      removeAttribute() { image.cancelled = true },
    }
    images.push(image)
    return image as unknown as HTMLImageElement
  })
  return { cache, songs, images }
}

test('prefetch stays bounded, deduplicates and discards obsolete decodes on reversal and unmount', async () => {
  const { cache, songs, images } = fixture()
  cache.prefetch(songs, 21, 30, 180)
  cache.prefetch(songs, 22, 31, 180)
  assert.equal(images.length, 12)
  assert.match(images[0].src, /30\.jpg\?param=160y160$/)
  cache.prefetch(songs, 21, 30, -180)
  assert.equal(images.length, 24)
  assert.ok(images.slice(0, 12).every(image => image.cancelled))
  assert.match(images[12].src, /20\.jpg\?param=160y160$/)
  cache.clear()
  assert.ok(images.every(image => image.cancelled))
  images.forEach(image => image.finish())
  await new Promise(resolve => setImmediate(resolve))
  cache.prefetch(songs, 21, 30, 0)
  assert.equal(images.length, 29)
})

test('decoded small covers can be reused on return while full-size responses are not retained', async () => {
  const { cache, songs, images } = fixture()
  cache.prefetch(songs, 0, 15, 0)
  images[0].naturalWidth = 1200
  images.forEach(image => image.finish())
  await new Promise(resolve => setImmediate(resolve))
  cache.prefetch(songs, 56, 71, 0)
  cache.prefetch(songs, 0, 15, 0)
  assert.equal(images.length, 11)
  assert.equal(images[10].src, images[0].src)
})
