// Match the row used by TrackList's virtual spacers. A partial row must survive navigation too.
export const trackRowHeight = 66
export type LibraryPosition = { y: number; row?: number; id?: string; offset?: number }
type Tracks = readonly { id: string }[]

export function capturePosition(y: number, top: number, songs: Tracks): LibraryPosition {
  const row = Math.floor((y - top) / trackRowHeight)
  if (!songs[row]) return { y }
  return { y, row, id: songs[row].id, offset: y - top - row * trackRowHeight }
}

export function positionY(saved: LibraryPosition | undefined, top: number, songs: Tracks) {
  if (!saved) return 0
  if (saved.row === undefined || !saved.id) return saved.y
  // A refresh may have inserted new favorites. Prefer the same occurrence on lists with duplicates.
  const row = songs[saved.row]?.id === saved.id ? saved.row : songs.findIndex(song => song.id === saved.id)
  return row < 0 ? saved.y : top + row * trackRowHeight + (saved.offset ?? 0)
}

export function libraryPath(path: unknown): path is string {
  return typeof path === 'string' && path.length <= 1024 &&
    /^\/(?:daily|discover|favorites|playlist\/[\w-]+|search(?:\?q=[^#]*)?)$/.test(path)
}

// Keep searches in memory for this app session only. A new renderer can rehydrate after tray eviction.
export class LibraryPositions {
  private pages = new Map<string, LibraryPosition>()
  get last() { return [...this.pages.keys()].at(-1) ?? '/daily' }

  get(path: string) { return this.pages.get(path) }
  clear() { this.pages.clear() }

  put(path: string, position: LibraryPosition) {
    if (!libraryPath(path) || !Number.isFinite(position.y)) return
    this.pages.delete(path)
    this.pages.set(path, position)
    if (this.pages.size > 20) this.pages.delete(this.pages.keys().next().value!)
  }

  encode() { return JSON.stringify([...this.pages]) }

  restore(value?: string) {
    if (!value) return
    try {
      const entries = JSON.parse(value)
      if (!Array.isArray(entries)) return
      for (const [key, entry] of entries) {
        if (!entry || !Number.isFinite(entry.y)) continue
        const { y, id, row, offset } = entry
        this.put(key, typeof id === 'string' && Number.isSafeInteger(row) && Number.isFinite(offset)
          ? { y, id, row, offset } : { y })
      }
    } catch { /* A stale renderer snapshot should never block opening the library. */ }
  }
}
