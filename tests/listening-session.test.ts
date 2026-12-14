import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { ListeningSession } from '../server/listening-session.ts'
import { NetworkPlayer } from '../server/network-player.ts'
import { emptyPlayback, type Song } from '../shared/music.ts'

const queue: Song[] = ['1', '2'].map(id => ({
  id, title: '歌曲 ' + id, artist: '歌手', album: '专辑', duration: 300, availability: 'available',
  artwork: { url: 'https://p1.music.126.net/sample/cover.jpg?private=hidden' },
}))
const state = { ...emptyPlayback(), queue, song: queue[1], index: 1, position: 19, playing: true, duration: 300, queueVersion: 'snapshot' }

async function fixture(t: TestContext) {
  const folder = await mkdtemp(join(tmpdir(), 'cloud-listening-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const journal = new ListeningSession(folder)
  await journal.open('one')
  return { journal, path: join(folder, 'listening.json') }
}

test('the Mac journal only persists public queue metadata for its verified account', async t => {
  const { journal, path } = await fixture(t)
  journal.remember({ ...state, buffering: true })
  assert.deepEqual(journal.history(), [])
  journal.remember({ ...state, queue: queue.map(song => ({ ...song, url: 'stream-secret' })) })
  journal.remember({ ...state, position: 20 })
  await journal.flush()
  assert.doesNotMatch(await readFile(path, 'utf8'), /stream-secret|private|hidden/)
  assert.equal((await journal.open('one'))?.position, 20)
  assert.deepEqual(journal.history().map(item => item.id), ['2'])
  assert.equal(await journal.open('two'), undefined)
  assert.deepEqual(journal.history(), [])
  await writeFile(path, '{')
  assert.equal(await journal.open('one'), undefined)
})

test('clearing recent songs preserves the paused queue and logout wins races with delayed writes', async t => {
  const { journal, path } = await fixture(t)
  journal.remember(state)
  await journal.clearHistory()
  journal.remember({ ...state, position: 25 })
  await journal.flush()
  assert.equal((await journal.open('one'))?.index, 1)
  assert.deepEqual(journal.history(), [])
  journal.remember(state)
  await journal.clear()
  await assert.rejects(readFile(path), { code: 'ENOENT' })
})

test('restoring a warmed player stays silent until resume and seeks inside a fresh trial', async () => {
  const requests: string[] = []
  const commands: unknown[][] = []
  const player = new NetworkPlayer(async id => {
    requests.push(id)
    return { url: 'new-stream', trial: { start: 48, end: 78 } }
  }, () => ({
    started: true, close() {}, async send(command) { commands.push(command) },
  }))
  player.restore({ queue, index: 1, duration: 300, position: 19 })
  const paused = await player.read()
  assert.equal(paused.playing, false)
  assert.equal(paused.position, 19)
  await player.reloadCurrent()
  await player.act({ type: 'seek', position: 22 }, new Map(), false)
  assert.deepEqual(requests, [])
  assert.deepEqual(commands, [])
  await player.act({ type: 'resume' }, new Map(), true)
  assert.deepEqual(requests, ['2'])
  assert.deepEqual(commands[0], ['loadfile', 'new-stream', 'replace', -1, 'start=70,end=78'])
  assert.equal((await player.read()).position, 22)
})
