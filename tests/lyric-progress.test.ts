import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lyricScrollPadding, syncLyricWord } from '../src/lyric-progress.ts'

test('first and final lyrics share the readable center after a resize or a translation reflow', () => {
  for (const [height, inset, first, last] of [[585, 108, 30, 30], [620, 108, 78, 55], [420, 92, 24, 56]]) {
    const { top, bottom } = lyricScrollPadding(height, inset, first, last)
    assert.equal(top + first / 2, (height - inset) / 2)
    assert.equal(height - bottom - last / 2, (height - inset) / 2)
  }
})

test('one timed lyric fills the viewport without scrolling and oversized rows never get negative padding', () => {
  const { top, bottom } = lyricScrollPadding(600, 100, 32, 32)
  assert.equal(top + 32 + bottom, 600)
  assert.deepEqual(lyricScrollPadding(190, 100, 128, 380), { top: 0, bottom: 0 })
})

// Reproduce the automatic rewind that a browser performs on play() at an effect's end.
function word(end: number) {
  return {
    playState: 'paused' as AnimationPlayState,
    currentTime: 0,
    pause() { this.playState = 'paused' },
    play() {
      if (this.currentTime >= end) this.currentTime = 0
      this.playState = 'running'
    },
  }
}

test('resuming midway through a karaoke line holds completed words and starts upcoming ones at the song clock', () => {
  const ends = [13000, 26000, 39000]
  const effects = ends.map(word)
  for (const running of [false, true]) {
    effects.forEach((effect, i) => syncLyricWord(effect, 28000, ends[i], running))
  }
  assert.deepEqual(effects.map(effect => effect.currentTime), [13000, 26000, 28000])
  assert.deepEqual(effects.map(effect => effect.playState), ['paused', 'paused', 'running'])
  effects.forEach((effect, i) => syncLyricWord(effect, 11000, ends[i], true))
  assert.ok(effects.every(effect => effect.currentTime === 11000 && effect.playState === 'running'))
})

test('holding and seeking a lyric is exact, but small playback clock jitter does not restart animations', () => {
  const effect = word(52000)
  syncLyricWord(effect, 39000, 52000, true)
  syncLyricWord(effect, 39045, 52000, true)
  assert.equal(effect.currentTime, 39000)
  syncLyricWord(effect, 39045, 52000, false)
  assert.equal(effect.currentTime, 39045)
  assert.equal(effect.playState, 'paused')
  syncLyricWord(effect, 46000, 52000, true)
  assert.equal(effect.currentTime, 46000)
  syncLyricWord(effect, 52000, 52000, true)
  assert.equal(effect.currentTime, 52000)
  assert.equal(effect.playState, 'paused')
})
