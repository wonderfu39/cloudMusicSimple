import type { DesktopLyricsState, PlaybackPoll, PlaybackSnapshot } from '../shared/music'
import type { AccountGlassBounds, GlassLayout } from '../shared/window-glass'

export interface DesktopWindowState {
  maximized: boolean
  fullScreen: boolean
  windowCornerRadius: number
  glassAvailable: boolean
}

declare global {
  interface Window {
    desktopWindow?: {
      usesCustomTitleBar: boolean
      minimize(): void
      toggleMaximize(): void
      close(): void
      getState(): Promise<DesktopWindowState>
      positionOverlay(kind: 'account' | 'player', bounds: AccountGlassBounds | null): Promise<boolean>
      setGlass(layout: GlassLayout | null): Promise<boolean>
      onStateChanged(listener: (state: DesktopWindowState) => void): () => void
    }
    desktopPlayback?: {
      getSnapshot(): Promise<PlaybackSnapshot>
      setVisible(visible: boolean): void
      onPlaybackChanged(listener: (snapshot: PlaybackPoll) => void): () => void
    }
    desktopLyrics?: {
      open(): Promise<DesktopLyricsState>
      close(): Promise<DesktopLyricsState>
      lock(): Promise<DesktopLyricsState>
      unlock(): Promise<DesktopLyricsState>
      setTranslation(show: boolean): Promise<DesktopLyricsState>
      resize(size: { width: number; height: number }): void
      getState(): Promise<DesktopLyricsState>
      getHoverState(): Promise<boolean>
      onStateChanged(listener: (state: DesktopLyricsState) => void): () => void
      onHoverChanged(listener: (hovered: boolean) => void): () => void
    }
  }
}
