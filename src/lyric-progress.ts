/** Leave enough scroll range at both ends to center the first and final timed rows above the transport. */
export function lyricScrollPadding(height: number, inset: number, firstRow: number, lastRow: number) {
  const center = Math.max(0, height - inset) / 2
  return {
    top: Math.max(0, center - firstRow / 2),
    bottom: Math.max(0, height - center - lastRow / 2),
  }
}

/** Drive each word on the song's timeline, including any silence before the first syllable. */
export function syncLyricWord(
  animation: Pick<Animation, 'currentTime' | 'playState' | 'pause' | 'play'>,
  positionMs: number, endMs: number, running: boolean,
) {
  const position = Math.max(0, Math.min(positionMs, endMs))
  // Web Animations restarts a completed effect at zero on play(). Keep sung
  // words filled on resume, and let a backwards seek unlock them individually.
  if (!running || position >= endMs) {
    if (animation.playState !== 'paused') animation.pause()
    if (animation.currentTime !== position) animation.currentTime = position
    return
  }
  if (animation.playState !== 'running' || Math.abs(Number(animation.currentTime) - position) > 90) {
    animation.currentTime = position
  }
  if (animation.playState !== 'running') animation.play()
}
