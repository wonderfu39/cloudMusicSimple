import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MacMedia, readMediaArtwork, type MediaAddon } from '../electron/mac-media.ts'
import { emptyPlayback, type Playback } from '../shared/music.ts'
import { changeVolume, defaultVolume, parseVolume } from '../shared/player-volume.ts'
import { parseSettings } from '../server/settings-file.ts'

function track(id: string, playing = true): Playback {
  return {
    ...emptyPlayback(), playing, sampledAt: Date.now(), duration: 100,
    song: { id, title: '测试', artist: '歌手', album: '专辑', duration: 100, availability: 'available',
      artwork: { url: 'https://p1.music.126.net/' + id + '.jpg' } },
  }
}

function setup() {
  const sent: Array<{ id: string; publish: boolean; artworkRevision: number; artwork?: string }> = []
  const requests: Array<{ url: string; signal: AbortSignal; resolve(value: Buffer): void }> = []
  const addon: MediaAddon = {
    configureMedia: () => true, toggleMiniPlayer: () => true, stopMedia: () => {},
    updateMedia: (payload, image) => sent.push({ ...JSON.parse(payload.toString()), artwork: image?.toString() }),
  }
  const controller = new MacMedia(addon, (url, signal) => new Promise(resolve => requests.push({ url, signal, resolve })))
  return { controller, sent, requests }
}

test('restored media waits for playback and steady samples do not republish metadata', async () => {
  const { controller, sent, requests } = setup()
  controller.update(track('one', false))
  requests[0].resolve(Buffer.from('one'))
  await Promise.resolve()
  assert.deepEqual(sent.map(s => s.publish), [false, false])
  const active = track('one')
  controller.update(active)
  controller.update({ ...active, sampledAt: active.sampledAt + 2000, position: 2 })
  assert.equal(sent.length, 3)
  assert.equal(sent[2].publish, true)
  controller.update({ ...active, position: 42 })
  controller.update({ ...active, position: 42, playing: false })
  controller.update(emptyPlayback())
  assert.deepEqual(sent.slice(3).map(s => [s.id, s.publish]), [['one', true], ['one', true], ['', true]])
})

test('only resized CDN artwork reaches macOS and late covers never replace the latest track', async () => {
  const { controller, sent, requests } = setup()
  const invalid = track('local')
  invalid.song!.artwork = { url: 'https://p1.music.126.net@localhost/secret' }
  controller.update(invalid)
  assert.equal(requests.length, 0)
  controller.update(track('one'))
  controller.update(track('two'))
  assert.ok(requests[0].signal.aborted)
  assert.equal(requests[1].url, 'https://p1.music.126.net/two.jpg?param=320y320')
  requests[1].resolve(Buffer.from('two'))
  requests[0].resolve(Buffer.from('one'))
  await Promise.resolve()
  assert.deepEqual(sent.filter(s => s.artwork).map(s => s.artwork), ['two'])
  controller.update(track('three'))
  controller.update(track('two'))
  assert.equal(requests.length, 3)
  assert.equal(sent.at(-1)?.artwork, 'two')
  controller.update(track('four'))
  controller.close()
  assert.equal(requests.at(-1)?.signal.aborted, true)
})

test('an artwork refresh resets the native image even if the song ID stays the same', async () => {
  const { controller, sent, requests } = setup()
  controller.update(track('same'))
  const fresh = track('same')
  fresh.song!.artwork = { url: 'https://p2.music.126.net/new.jpg' }
  controller.update(fresh)
  assert.ok(requests[0].signal.aborted)
  requests[0].resolve(Buffer.from('late'))
  requests[1].resolve(Buffer.from('fresh'))
  await Promise.resolve()
  assert.deepEqual(sent.map(s => [s.artworkRevision, s.artwork]), [[1, undefined], [2, undefined], [2, 'fresh']])
})

test('media downloads reject redirects, unexpected types and oversized streams without a content length', async t => {
  const responses = [
    new Response('page', { headers: { 'Content-Type': 'text/html' } }),
    new Response(new Uint8Array(2 * 1024 * 1024 + 1), { headers: { 'Content-Type': 'image/png' } }),
    new Response('data', { headers: { 'Content-Type': 'image/jpeg' } }),
  ]
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    assert.equal(init.redirect, 'error')
    assert.equal(init.credentials, 'omit')
    return responses.shift()
  })
  const load = () => readMediaArtwork('https://p1.music.126.net/cover.jpg', new AbortController().signal)
  assert.equal(await load(), undefined)
  assert.equal(await load(), undefined)
  assert.deepEqual(await load(), Buffer.from('data'))
})

test('muting preserves gain, slider input unmutes and invalid settings cannot amplify playback', () => {
  const low = changeVolume(defaultVolume, 22.2)
  const muted = changeVolume(low, 'mute')
  assert.deepEqual(changeVolume(muted, 'mute'), low)
  assert.deepEqual(changeVolume(muted, 45), { level: 45, muted: false })
  assert.deepEqual(changeVolume(low, 105), defaultVolume)
  assert.equal(changeVolume(low, -1).level, 0)
  assert.equal(parseVolume({ level: NaN, muted: false }), undefined)
  assert.equal(parseSettings('{"volume":-1}').volume, undefined)
  assert.deepEqual(parseSettings(JSON.stringify({ volume: muted })).volume, muted)
})
