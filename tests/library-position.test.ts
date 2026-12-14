import assert from 'node:assert/strict'
import { test } from 'node:test'
import { capturePosition, LibraryPositions, positionY, trackRowHeight } from '../src/library-position.ts'

test('a library anchor follows the visible song past an insertion and a taller header', () => {
  const songs = Array.from({ length: 1000 }, (_, i) => ({ id: String(i) }))
  const y = 200 + 411 * trackRowHeight + 28
  const saved = capturePosition(y, 200, songs)
  assert.equal(positionY(saved, 224, [{ id: 'new' }, ...songs]), y + 24 + trackRowHeight)
  assert.equal(positionY(saved, 224, []), y)
  assert.equal(positionY(capturePosition(10, 200, songs), 300, songs), 10)
  assert.equal(positionY(capturePosition(266, 200, [songs[0], songs[0]]), 200, [songs[0], songs[0]]), 266)
})

test('tray eviction restores distinct searches, a safe return path and a bounded session', () => {
  const before = new LibraryPositions()
  for (let i = 0; i < 22; ++i) before.put('/playlist/' + i, { y: i })
  before.put('/search?q=one', { y: 16 })
  before.put('/search?q=two', { y: 50 })
  const after = new LibraryPositions()
  after.restore(before.encode())
  after.put('//example.com', { y: 80 })
  after.put('/now-playing', { y: 30 })
  assert.equal(after.last, '/search?q=two')
  assert.equal(after.get('/playlist/1'), undefined)
  assert.equal(after.get('/search?q=one')?.y, 16)
  after.clear()
  after.restore('{')
  assert.equal(after.last, '/daily')
})
