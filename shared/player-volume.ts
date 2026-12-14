export interface PlayerVolume {
  level: number
  muted: boolean
}

export const defaultVolume: PlayerVolume = { level: 100, muted: false }

/** This is the player's own gain. Never amplify above unity or change the system mixer. */
export function parseVolume(value: unknown): PlayerVolume | undefined {
  if (!value || typeof value !== 'object') return
  const { level, muted } = value as Partial<PlayerVolume>
  if (typeof level !== 'number' || !Number.isFinite(level) || typeof muted !== 'boolean') return
  return { level: Math.max(0, Math.min(100, Math.round(level))), muted }
}

export function changeVolume(current: PlayerVolume, change: number | 'mute'): PlayerVolume {
  if (change === 'mute') return current.level === 0 ? { level: 50, muted: false } : { ...current, muted: !current.muted }
  return parseVolume({ level: change, muted: false }) ?? current
}
