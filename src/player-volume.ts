import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { changeVolume, defaultVolume } from '../shared/player-volume'

/** Keep keyboard, inline slider and status panel on the same player volume. */
export function usePlayerVolume() {
  const desktop = window.desktopPlayback
  const available = Boolean(desktop?.volume)
  const value = ref(defaultVolume)
  const level = computed(() => value.value.muted ? 0 : value.value.level)
  let unsubscribe: (() => void) | undefined
  let pending = 0

  async function adjust(change?: number | 'mute') {
    if (!desktop?.volume) return
    const request = ++pending
    // Update locally so a slow mpv reply cannot make a moving slider lag the pointer.
    const before = value.value
    if (change !== undefined) value.value = changeVolume(before, change)
    try {
      const current = await desktop.volume(change)
      if (pending === request) value.value = current
    } catch {
      if (pending === request) value.value = before
    }
  }

  function shortcut(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
        !event.metaKey || event.ctrlKey || event.altKey ||
        (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input,textarea,select')))) return
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      void adjust(level.value + (event.key === 'ArrowUp' ? 5 : -5))
    } else if (event.shiftKey && event.key.toLowerCase() === 'm') {
      event.preventDefault()
      if (!event.repeat) void adjust('mute')
    }
  }

  onMounted(() => {
    if (!available) return
    unsubscribe = desktop?.onVolumeChanged?.(current => {
      ++pending
      value.value = current
    })
    document.addEventListener('keydown', shortcut)
    void adjust()
  })
  onBeforeUnmount(() => {
    unsubscribe?.()
    document.removeEventListener('keydown', shortcut)
  })
  return { available, level, adjust }
}
