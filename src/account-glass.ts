import { nextTick, onBeforeUnmount, shallowRef, watch, type Ref } from 'vue'

/** Keep the Vue controls and their store, moving only the DOM to the native overlay. */
export function useAccountGlass(active: Ref<boolean>, anchor: Ref<HTMLElement | undefined>, panel: Ref<HTMLElement | undefined>, dismiss: () => void, kind: 'account' | 'player' = 'account') {
  const target = shallowRef<HTMLElement>()
  let cleanup: (() => void) | undefined
  watch(active, async enabled => {
    cleanup?.()
    if (!enabled || !window.desktopWindow?.positionOverlay) return
    const child = window.open('about:blank', `cloudmusic-${kind}`)
    if (!child) return
    const doc = child.document
    const style = doc.createElement('style')
    // Copy the resolved same-origin styles synchronously, including Vite's development sheets.
    style.textContent = Array.from(document.styleSheets, sheet =>
      Array.from(sheet.cssRules, rule => rule.cssText).join('\n')).join('\n')
    doc.head.append(style)
    doc.documentElement.className = `${kind}-overlay-document`
    if (kind === 'player') doc.body.className = 'mac-shell native-glass'
    doc.body.dataset.ink = 'light'
    target.value = doc.body
    let disposed = false
    let geometry = ''
    function update() {
      if (disposed || !anchor.value || !panel.value) return
      const box = anchor.value.getBoundingClientRect()
      const css = getComputedStyle(anchor.value)
      const el = panel.value
      el.style.width = box.width + 'px'
      if (kind === 'player') el.style.borderRadius = css.borderTopLeftRadius
      el.style.maxHeight = css.maxHeight
      const bounds = { x: box.x, y: box.y, width: box.width, height: kind === 'player' ? box.height : el.offsetHeight, radius: parseFloat(css.borderTopLeftRadius) }
      const layout = kind === 'player' ? { ...bounds, detail: anchor.value.dataset.detail === 'true' } : bounds
      const key = JSON.stringify(layout)
      if (key === geometry || bounds.height < 1) return
      geometry = key
      void window.desktopWindow!.positionOverlay(kind, layout).then(ok => {
        if (!ok && !disposed) stop()
      }).catch(() => { if (!disposed) stop() })
    }
    function onKey(event: KeyboardEvent) {
      // The non-key panel receives forwarded keystrokes. Activate its focused
      // control on keydown because macOS can deliver the release to the parent.
      const control = doc.activeElement as HTMLElement | null
      if ((event.key === ' ' || event.key === 'Enter') &&
          control?.matches('button:enabled, input[type="checkbox"]:enabled')) {
        event.preventDefault()
        if (!event.repeat) control.click()
        return
      }
      if (event.key !== 'Escape') return
      event.preventDefault()
      dismiss()
    }
    const observer = new ResizeObserver(update)
    // Teleported content gets its resize notifications in the child document.
    // Measure the layout box before transforms so entry animation cannot crop the QR.
    const panelObserver = new (child as Window & typeof globalThis).ResizeObserver(update)
    // At narrow widths a route can change the material without resizing the bar.
    const appearance = new MutationObserver(update)
    function stop() {
      disposed = true
      cleanup = undefined
      observer.disconnect()
      panelObserver.disconnect()
      appearance.disconnect()
      window.removeEventListener('resize', update)
      if (kind === 'player') panel.value?.style.removeProperty('border-radius')
      doc.removeEventListener('keydown', onKey)
      if (panel.value) {
        panel.value.style.removeProperty('width')
        panel.value.style.removeProperty('max-height')
      }
      target.value = undefined
      // Let Vue move the controls back before releasing the child document.
      void nextTick(() => { if (!target.value) void window.desktopWindow?.positionOverlay(kind, null) })
    }
    cleanup = stop
    doc.addEventListener('keydown', onKey)
    window.addEventListener('resize', update)
    await nextTick()
    if (disposed || !anchor.value || !panel.value) return
    if (kind === 'player') appearance.observe(anchor.value, { attributes: true, attributeFilter: ['data-detail'] })
    // QR insertion/removal can happen while the panel is inactive and its rendering is throttled.
    if (kind === 'account') appearance.observe(panel.value, { childList: true, subtree: true })
    observer.observe(anchor.value)
    panelObserver.observe(panel.value)
    update()
  }, { flush: 'post' })
  onBeforeUnmount(() => cleanup?.())
  return target
}
