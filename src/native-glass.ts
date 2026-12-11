import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import type { GlassLayout, GlassRegion, GlassSurfaceId } from '../shared/window-glass'

const surfaces = [
  ['sidebar', '.sidebar'],
  ['search', '.search-form'],
  ['account', '.account-button'],
] as const satisfies ReadonlyArray<readonly [GlassSurfaceId, string]>

/** Keep the web wallpaper available to CSS popovers while exposing each native rounded panel. */
function wallpaperClip({ viewportWidth, viewportHeight }: GlassLayout, regions: GlassRegion[]) {
  const outlines = [`M 0 0 h ${viewportWidth} v ${viewportHeight} H 0 Z`]
  for (const { x, y, width, height, radius } of regions) {
    const r = Math.min(radius, width / 2, height / 2)
    const right = x + width
    const bottom = y + height
    const arc = `A ${r} ${r} 0 0 1`
    // CSS resolves oversized radii against the shorter edge, including in compact windows.
    outlines.push(`M ${x + r} ${y} H ${right - r} ${arc} ${right} ${y + r}
      V ${bottom - r} ${arc} ${right - r} ${bottom} H ${x + r} ${arc} ${x} ${bottom - r}
      V ${y + r} ${arc} ${x + r} ${y} Z`.replace(/\s+/g, ' '))
  }
  return `path(evenodd, "${outlines.join(' ')}")`
}

/** Keep the native material under the existing DOM controls, including during sidebar transitions. */
export function useNativeGlass(
  shell: Ref<HTMLElement | undefined>,
  enabled: Ref<boolean>,
  wallpaper: () => string,
  veil: Ref<number>,
) {
  const ready = ref(false)
  const bridge = window.desktopWindow
  let observer: ResizeObserver | undefined
  let observedPage: Element | null = null
  let frame = 0
  let lastLayout = 'null'
  let revision = 0

  function measure(root: HTMLElement): GlassLayout | null {
    const regions: GlassRegion[] = []
    for (const [id, selector] of surfaces) {
      const node = root.querySelector<HTMLElement>(selector)
      if (!node) return null
      const { x, y, width, height } = node.getBoundingClientRect()
      // The narrow library layout deliberately hides its sidebar until the drawer opens.
      if ((!width || !height) && id === 'sidebar') continue
      if (!width || !height) return null
      const radius = parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0
      // The clear material uses light foregrounds on every wallpaper.
      regions.push({ id, x, y, width, height, radius, dark: true })
    }
    const page = root.querySelector('.music-page')
    if (page !== observedPage) {
      if (observedPage) observer?.unobserve(observedPage)
      if (page) observer?.observe(page)
      observedPage = page
    }
    const card = page?.querySelector<HTMLElement>('.track-table, .empty-state')
    const viewport = card?.closest('main')
    if (card && viewport) {
      // Virtual lists may be thousands of rows tall. Only the slice inside the
      // scrolling viewport should refract the wallpaper, including at its rounded edge.
      const bounds = card.getBoundingClientRect()
      const clip = viewport.getBoundingClientRect()
      const x = Math.max(bounds.left, clip.left)
      const y = Math.max(bounds.top, clip.top)
      const width = Math.min(bounds.right, clip.right) - x
      const height = Math.min(bounds.bottom, clip.bottom) - y
      if (width >= 1 && height >= 1) {
        const radius = Math.min(parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0, width / 2, height / 2)
        regions.push({ id: 'songs', x, y, width, height, radius, dark: true })
      }
    }
    return { viewportWidth: window.innerWidth, viewportHeight: window.innerHeight, regions, wallpaper: wallpaper(), veil: veil.value }
  }

  async function update() {
    frame = 0
    if (!bridge?.setGlass) return
    const root = shell.value
    const layout = enabled.value && root ? measure(root) : null
    const key = JSON.stringify(layout)
    if (lastLayout === key) return
    lastLayout = key
    if (layout) {
      // Only underlays cut the web wallpaper. The floating transport samples the composited page.
      root?.style.setProperty('--glass-wallpaper-clip', wallpaperClip(layout, layout.regions))
    } else {
      root?.style.removeProperty('--glass-wallpaper-clip')
    }
    const request = ++revision
    if (!layout) ready.value = false
    try {
      const applied = await bridge.setGlass(layout)
      // A completed request from a previous route must not expose the transparent canvas.
      if (request === revision) ready.value = Boolean(layout && applied && enabled.value)
    } catch {
      if (request === revision) ready.value = false
    }
  }

  function schedule() {
    if (bridge?.setGlass && !frame) frame = requestAnimationFrame(update)
  }

  function observe() {
    observer?.disconnect()
    observedPage = null
    const root = shell.value
    if (!enabled.value || !root) {
      // Disable immediately so rapid off/on changes cannot reuse an obsolete ready state.
      ready.value = false
      cancelAnimationFrame(frame)
      void update()
      return
    }
    if (observer) {
      observer.observe(root)
      for (const [, selector] of surfaces) {
        const node = root.querySelector(selector)
        if (node) observer.observe(node)
      }
      // The search form can translate without changing width as its parent animates.
      const content = root.querySelector('.main-shell')
      if (content) observer.observe(content)
    }
    schedule()
  }

  onMounted(() => {
    if (!bridge?.setGlass) return
    observer = new ResizeObserver(schedule)
    observe()
  })
  watch([shell, enabled], observe, { flush: 'post' })
  watch([wallpaper, veil], schedule, { flush: 'post' })
  onBeforeUnmount(() => {
    observer?.disconnect()
    cancelAnimationFrame(frame)
    revision++
    if (lastLayout !== 'null') void bridge?.setGlass(null).catch(() => undefined)
  })
  return { ready, schedule }
}
