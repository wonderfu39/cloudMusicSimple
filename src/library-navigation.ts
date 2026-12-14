import { onBeforeUnmount, onMounted, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from 'vue-router'
import { capturePosition, LibraryPositions, positionY } from './library-position'

const positions = new LibraryPositions()
const desktop = window.desktopWindow
const mac = desktop?.usesCustomTitleBar === false

export const lastLibraryPage = () => positions.last
export function forgetLibrary() {
  positions.clear()
  desktop?.saveLibrary?.('')
}

// Resolve before the first route, in parallel with the initial page chunk and session request.
export const libraryReady = desktop?.readLibrary?.().then(value => positions.restore(value)).catch(() => {})

export function useLibraryNavigation(
  session: { authenticated: boolean },
  content: () => readonly { id: string }[] | undefined,
  refresh?: () => void,
) {
  const route = useRoute()
  let pending = true
  let unsubscribe: (() => void) | undefined

  function tableTop(view: HTMLElement) {
    const rows = view.querySelector('.track-table [role=rowgroup]')
    return rows ? view.scrollTop + rows.getBoundingClientRect().top - view.getBoundingClientRect().top : 0
  }

  function save() {
    const view = document.getElementById('main')
    // A late pagehide after logout must not repopulate the previous account's searches.
    if (!mac || !view || !session.authenticated) return
    // An unloaded route can still be the source of a detail navigation. Keep its earlier anchor.
    const rows = content()
    positions.put(route.fullPath, rows && !pending ? capturePosition(view.scrollTop, tableTop(view), rows)
      : positions.get(route.fullPath) ?? { y: 0 })
    desktop?.saveLibrary?.(positions.encode())
  }

  function restore() {
    const view = document.getElementById('main')
    if (!pending || !view) return
    const rows = content()
    if (!mac || !rows) {
      view.scrollTop = 0
      pending = mac
      return
    }
    pending = false
    view.scrollTop = positionY(positions.get(route.fullPath), tableTop(view), rows)
    // Set the first visible virtual rows before the browser has a chance to paint empty spacers.
    refresh?.()
  }

  onBeforeRouteLeave(save)
  onBeforeRouteUpdate(save)
  watch(() => route.fullPath, () => { pending = true; restore() }, { flush: 'post' })
  watch(content, restore, { flush: 'post' })
  onMounted(() => {
    restore()
    if (!mac) return
    unsubscribe = desktop.onStateChanged(state => { if (!state.visible) save() })
    window.addEventListener('pagehide', save)
  })
  onBeforeUnmount(() => {
    unsubscribe?.()
    window.removeEventListener('pagehide', save)
  })
}
