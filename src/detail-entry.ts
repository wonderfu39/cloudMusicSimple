// The artwork and the glass share a symmetric pace in either direction.
export const detailMotion = { duration: 540, easing: 'cubic-bezier(.38,.08,.62,.92)' }

// The floating player can live in a separate NSPanel. Store viewport coordinates
// before Vue Router removes its link so the detail page can animate the same art.
export interface CoverEntry {
  songId: string
  x: number
  y: number
  width: number
  thumbnail?: string
  returning?: boolean
}

let pending: (CoverEntry & { time: number }) | undefined

export function rememberCover(entry: CoverEntry) {
  pending = { ...entry, time: performance.now() }
}

export function takeCover(songId?: string, returning = false) {
  const entry = pending
  pending = undefined
  if (entry && Boolean(entry.returning) === returning && entry.songId === songId && performance.now() - entry.time < 2000) return entry
}
