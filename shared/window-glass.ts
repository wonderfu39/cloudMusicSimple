export type GlassSurfaceId = 'sidebar' | 'search' | 'account' | 'player' | 'songs'

/** Bounds are viewport CSS pixels. Only the main process converts them to AppKit points. */
export interface GlassRegion {
  id: GlassSurfaceId
  x: number
  y: number
  width: number
  height: number
  radius: number
  dark: boolean
}

export interface GlassLayout {
  viewportWidth: number
  viewportHeight: number
  regions: GlassRegion[]
  wallpaper: string
  veil: number
}

export type AccountGlassBounds = { x: number, y: number, width: number, height: number, radius: number, detail?: boolean }
