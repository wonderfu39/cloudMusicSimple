import { emptyPlayback, playbackPosition, type Playback } from '../shared/music.ts'
import { defaultVolume, type PlayerVolume } from '../shared/player-volume.ts'
import { cdnThumbnail } from '../src/artwork-url.ts'

/** One native object owns the status panel, MediaPlayer targets and published artwork. */
export interface MediaAddon {
  configureMedia(command: (action: string, value: number) => void): boolean
  toggleMiniPlayer(x: number, y: number): boolean
  updateMedia(state: Buffer, artwork?: Buffer): void
  stopMedia(): void
}

const maxArtwork = 2 * 1024 * 1024

/** Never forward credentials or follow redirects from a public catalog or a restored queue. */
export async function readMediaArtwork(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]), redirect: 'error', credentials: 'omit',
  })
  if (!response.ok || !/^image\/(png|jpeg|webp)(;|$)/i.test(response.headers.get('content-type') ?? '') ||
      Number(response.headers.get('content-length')) > maxArtwork) {
    await response.body?.cancel()
    return
  }
  const reader = response.body?.getReader()
  if (!reader) return
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return size ? Buffer.concat(chunks, size) : undefined
    size += value.length
    if (size > maxArtwork) {
      await reader.cancel()
      return
    }
    chunks.push(value)
  }
}

/** Publish changes, not polling ticks. The panel and the OS extrapolate between samples. */
export class MacMedia {
  private state: Playback = emptyPlayback()
  private sample?: Playback
  private gain = defaultVolume
  private solid = false
  private published = false
  private artworkRevision = 0
  private artworkTask?: AbortController
  private covers = new Map<string, Buffer>()
  private addon: MediaAddon
  private load: typeof readMediaArtwork

  constructor(addon: MediaAddon, load = readMediaArtwork) {
    this.addon = addon
    this.load = load
  }

  update(state: Playback) {
    const previous = this.sample
    this.state = state
    const changed = state.song?.id !== previous?.song?.id || state.song?.artwork?.url !== previous?.song?.artwork?.url
    if (!changed && previous && state.playing === previous.playing && state.buffering === previous.buffering &&
      state.duration === previous.duration && state.song?.title === previous.song?.title &&
      state.song?.artist === previous.song?.artist && state.song?.album === previous.song?.album &&
      Math.abs(state.position - playbackPosition(previous, state.sampledAt)) < .75) return
    this.sample = state
    // A restored queue is paused. Don't take over system media controls from another app at startup.
    const publish = this.published || state.playing
    this.published = Boolean(publish && state.song)
    if (changed) {
      // A refreshed track may acquire different artwork without changing its song ID.
      this.artworkRevision++
      this.artworkTask?.abort()
      if (!state.song) this.covers.clear()
    }
    const source = state.song?.artwork?.url
    const url = source && changed ? cdnThumbnail(source, 320) : undefined
    if (!url) return this.send(publish)
    const cached = this.covers.get(url)
    if (cached) {
      this.covers.delete(url)
      this.covers.set(url, cached)
      return this.send(publish, cached)
    }
    this.send(publish)
    const controller = this.artworkTask = new AbortController()
    void this.load(url, controller.signal).then(image => {
      if (!image || controller.signal.aborted) return
      this.covers.set(url, image)
      if (this.covers.size > 12) this.covers.delete(this.covers.keys().next().value!)
      this.send(this.published, image)
    }).catch(() => { /* Connectivity must never hold up playback or media commands. */ })
  }

  volume(gain: PlayerVolume) {
    this.gain = gain
    this.send(false)
  }

  performanceMode(solid: boolean) {
    if (this.solid === solid) return
    this.solid = solid
    this.send(false)
  }

  toggle(x: number, y: number) {
    return this.addon.toggleMiniPlayer(x, y)
  }

  private send(publish: boolean, image?: Buffer) {
    const { song, playing, duration, buffering } = this.state
    const payload = Buffer.from(JSON.stringify({
      id: song?.id ?? '', title: song?.title ?? '', artist: song?.artist ?? '', album: song?.album ?? '',
      position: playbackPosition(this.state, Date.now()), duration, playing, advancing: playing && !buffering,
      solid: this.solid, publish, artworkRevision: this.artworkRevision, ...this.gain,
    }))
    if (image) this.addon.updateMedia(payload, image)
    else this.addon.updateMedia(payload)
  }

  close() {
    this.artworkTask?.abort()
    this.covers.clear()
    this.addon.stopMedia()
  }
}
