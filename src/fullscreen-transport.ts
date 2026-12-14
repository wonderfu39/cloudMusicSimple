import { ref, watch, type Ref } from 'vue'

/** Auto-hide only during continuous full-screen listening. A pointer on the
 * detached controls, keyboard focus, menus and paused playback keep them usable. */
export function useFullscreenTransport(enabled: Ref<boolean>, allowMotion: () => boolean) {
  const over = ref(false)
  const resting = ref(false)
  const opacity = ref(1)

  watch([enabled, over], ([active, hover], _, cleanup) => {
    resting.value = false
    if (!active) return
    // AppKit can move a detached panel during full-screen transitions without
    // delivering pointerleave. A move on the host page means it is no longer over it.
    if (hover) {
      const leave = (event: PointerEvent) => {
        if (!(event.target instanceof Element) || !event.target.closest('.player')) over.value = false
      }
      window.addEventListener('pointermove', leave, { capture: true, passive: true })
      cleanup(() => window.removeEventListener('pointermove', leave, true))
      return
    }
    let last = performance.now()
    let timer = 0
    function check() {
      const remaining = last + 3400 - performance.now()
      if (remaining > 0) timer = window.setTimeout(check, remaining)
      else {
        timer = 0
        const focused = document.activeElement
        if (focused?.matches(':is(.player-anchor, .player *, .now-playing-header *):focus-visible')) return
        resting.value = true
      }
    }
    function wake() {
      resting.value = false
      last = performance.now()
      if (!timer) timer = window.setTimeout(check, 3400)
    }
    const events = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focusin', 'focusout']
    for (const event of events) window.addEventListener(event, wake, { capture: true, passive: true })
    wake()
    cleanup(() => {
      window.clearTimeout(timer)
      for (const event of events) window.removeEventListener(event, wake, true)
    })
  }, { immediate: true })

  watch(resting, (hidden, _, cleanup) => {
    const end = hidden ? 0 : 1
    if (!enabled.value || !allowMotion()) {
      opacity.value = end
      return
    }
    const start = opacity.value
    const begin = performance.now()
    let frame = 0
    function tick(now: number) {
      const t = Math.max(0, Math.min(1, (now - begin) / (hidden ? 220 : 150)))
      opacity.value = start + (end - start) * t * (2 - t)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    cleanup(() => cancelAnimationFrame(frame))
  })
  return { resting, opacity, over }
}
