import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { maxQueueLength, parseCachedSong, type PlaybackSnapshot, type Song } from '../shared/music.ts'

export interface ResumeQueue {
  queue: Song[]
  index: number
  position: number
  duration: number
}
const maxRecent = 100
const maxBytes = 8 * 1024 * 1024

function metadata(value: unknown) {
  const song = parseCachedSong(value)
  if (!song) return
  // Stream links, credentials and unrecognized image hosts never belong in the listening journal.
  const url = song.artwork?.url
  if (url && /^https:\/\/[\w.-]+\.music\.126\.net\//i.test(url)) song.artwork = { url: url.split(/[?#]/)[0] }
  else delete song.artwork
  return song
}

function cleanTracks(value: unknown, limit: number): Song[] | undefined {
  if (!Array.isArray(value) || value.length > limit) return
  const result: Song[] = []
  for (const entry of value) {
    const song = metadata(entry)
    if (!song) return
    result.push(song)
  }
  return result
}

/** One file for the verified Mac account. Never persist a live stream or automatically start audio. */
export class ListeningSession {
  private readonly file: string
  private owner = ''
  private saved?: ResumeQueue
  private recent: Song[] = []
  private lastId?: string
  private version = ''
  private writing = Promise.resolve()
  private generation = 0

  constructor(directory: string) { this.file = join(directory, 'listening.json') }

  async open(accountId: string) {
    const generation = ++this.generation
    this.owner = accountId
    this.recent = []
    this.version = ''
    this.lastId = this.saved = undefined
    await this.writing
    try {
      if ((await stat(this.file)).size > maxBytes) return
      const data = JSON.parse(await readFile(this.file, 'utf8'))
      if (generation !== this.generation || data?.accountId !== accountId) return
      const { index, position, duration } = data
      const queue = cleanTracks(data.queue, maxQueueLength)
      if (!queue || !Number.isInteger(index) || !queue[index] || !Number.isFinite(duration) ||
          duration < 0 || !Number.isFinite(position) || position < 0 || position > duration) return
      this.recent = cleanTracks(data.recent, maxRecent) ?? []
      this.lastId = this.recent[0]?.id
      this.saved = { queue, index, position, duration }
      return this.saved
    } catch { /* A missing or damaged journal starts with an empty player. */ }
  }

  history() { return this.recent }
  clearHistory() {
    this.recent = []
    return this.persist()
  }

  /** Called on a committed player event and at quit, never from a per-frame progress clock. */
  remember(state: PlaybackSnapshot) {
    if (!this.owner || !state.song || state.error || state.buffering || !state.queue[state.index]) return
    const queue = this.version === state.queueVersion && this.saved
      ? this.saved.queue : cleanTracks(state.queue, maxQueueLength)
    if (!queue) return
    this.version = state.queueVersion
    const { index, duration } = state
    this.saved = { queue, index, duration, position: Math.min(duration, Math.max(0, state.position)) }
    if (state.playing && this.lastId !== state.song.id) {
      this.lastId = state.song.id
      this.recent = [queue[index], ...this.recent.filter(song => song.id !== state.song!.id)].slice(0, maxRecent)
    }
    void this.persist()
  }

  private persist() {
    // Coalesce rapid skips. Serialize immediately before writing so logout cannot resurrect older data.
    const generation = ++this.generation
    this.writing = this.writing.then(async () => {
      if (!this.owner || !this.saved || generation !== this.generation) return
      const json = JSON.stringify({ accountId: this.owner, ...this.saved, recent: this.recent })
      if (Buffer.byteLength(json) > maxBytes) return
      const tmp = this.file + '.' + process.pid + '.tmp'
      await mkdir(dirname(this.file), { recursive: true })
      try {
        await writeFile(tmp, json, { mode: 0o600 })
        if (generation === this.generation) await rename(tmp, this.file)
      } finally {
        await rm(tmp, { force: true })
      }
    }).catch(() => { /* A full disk must not stop playback. */ })
    return this.writing
  }

  clear() {
    ++this.generation
    this.owner = this.version = ''
    this.recent = []
    this.lastId = this.saved = undefined
    this.writing = this.writing.then(() => rm(this.file, { force: true })).catch(() => {})
    return this.writing
  }

  flush() { return this.writing }
}
