import { coverThumbnail } from './artwork-url.ts'
import type { Song } from '../shared/music.ts'

const maxInFlight = 12
const maxEntries = 64

/** Warm the next rows outside the virtual DOM. Never retain full-size album art or a component tree. */
export class CoverCache {
  private ready = new Map<string, HTMLImageElement>()
  private loading = new Map<string, HTMLImageElement>()
  private direction = 0
  private cursor?: number
  private create: () => HTMLImageElement

  constructor(create = () => new Image()) { this.create = create }

  private cancel() {
    for (const image of this.loading.values()) image.removeAttribute('src')
    this.loading.clear()
  }

  private prepare(url: string) {
    const cached = this.ready.get(url)
    if (cached) {
      this.ready.delete(url)
      this.ready.set(url, cached)
      return
    }
    if (this.loading.has(url) || this.loading.size >= maxInFlight) return
    const image = this.create()
    this.loading.set(url, image)
    image.fetchPriority = 'low'
    image.decoding = 'async'
    image.src = url
    void image.decode().then(() => {
      // A cancelled decode can complete after a new request for the very same cover.
      if (this.loading.get(url) !== image || image.naturalWidth > 200 || image.naturalHeight > 200) return
      this.ready.set(url, image)
      if (this.ready.size > maxEntries) this.ready.delete(this.ready.keys().next().value!)
    }).catch(() => {
      // The visible CoverArt still has its regular thumbnail and original fallback.
    }).finally(() => { if (this.loading.get(url) === image) this.loading.delete(url) })
  }

  prefetch(songs: readonly Song[], first: number, last: number, delta: number) {
    const direction = Math.sign(delta) || this.direction || 1
    const cursor = direction > 0 ? last : first - 1
    if (this.cursor === cursor && this.direction === direction) return
    // Keep in-flight requests when the list catches up. Chromium can share them with visible images.
    if (direction !== this.direction || Math.abs(cursor - (this.cursor ?? cursor)) > maxInFlight) this.cancel()
    this.direction = direction
    this.cursor = cursor
    const count = delta ? maxInFlight : 5
    for (let i = 0; i < count && this.loading.size < maxInFlight; ++i) {
      const source = songs[cursor + i * direction]?.artwork?.url
      if (source) this.prepare(coverThumbnail(source))
    }
  }

  clear() {
    this.cancel()
    this.ready.clear()
    this.direction = 0
    this.cursor = undefined
  }
}
