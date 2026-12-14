import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'

/** CSS blends decoded layers from back to front. Keep a solid base during
 * A → B → C so the unfinished B transition never exposes the page underneath. */
export function useArtworkLayers(source: () => string, duration: number, hold: number) {
  const current = ref('')
  const stack = shallowRef<string[]>([])
  const urls = computed(() => {
    const url = source()
    return url && !stack.value.includes(url) ? [...stack.value, url] : stack.value
  })
  const underlay = shallowRef<string[]>([])
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  let disposed = false
  let cleanup: ReturnType<typeof setTimeout> | undefined
  let timeout: ReturnType<typeof setTimeout> | undefined
  let waiting = ''

  function show(next: string) {
    clearTimeout(timeout)
    timeout = undefined
    waiting = ''
    if (next === current.value) return
    // Reduced motion has no pending CSS transitions to wait for.
    if (reduced?.matches) {
      clearTimeout(cleanup)
      stack.value = next ? [next] : []
      underlay.value = []
      current.value = next
      return
    }
    // Reversals change only the opacity of the layers above the destination.
    // Reusing the same image nodes also avoids another download across documents.
    if (next && !stack.value.includes(next)) {
      if (stack.value.length === 3) {
        // At most two overlapping blends plus one pending decode. Coalesce
        // faster bursts to the latest request without extending the deadline.
        waiting = next
        return
      }
      stack.value = [...stack.value, next]
    }
    // After A → B → A → C, keep A behind C without fading B back in.
    // Only previously visible layers below the new destination can stay up.
    const index = stack.value.indexOf(next)
    underlay.value = index > 0
      ? stack.value.slice(0, index).filter(url => url === current.value || underlay.value.includes(url))
      : []
    current.value = next
    clearTimeout(cleanup)
    cleanup = setTimeout(() => {
      stack.value = current.value ? [current.value] : []
      underlay.value = []
      if (waiting && waiting === source()) show(waiting)
    }, duration + 32)
  }

  watch(source, url => {
    waiting = ''
    if (!url || stack.value.includes(url)) show(url)
    else if (current.value && !timeout) {
      // A burst of slow requests gets one grace period, never a stuck old cover.
      timeout = setTimeout(() => show(''), hold)
    }
  })

  async function loaded(event: Event) {
    const image = event.currentTarget as HTMLImageElement
    const url = image.getAttribute('src')
    if (!url || url !== source()) return
    // The network load can finish before the first frame is ready to paint.
    try { await image.decode() } catch {
      // A cancelled decode can still have a displayable frame in another document.
      if (!image.complete || !image.naturalWidth) return
    }
    // The return flight may keep this node connected after the page unmounts.
    if (!disposed && image.isConnected && url === source()) show(url)
  }

  onScopeDispose(() => {
    disposed = true
    clearTimeout(timeout)
    clearTimeout(cleanup)
  })
  return { current, underlay, urls, loaded, failed: () => show('') }
}
