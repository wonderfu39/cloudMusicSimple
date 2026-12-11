import { BrowserWindow, type BrowserWindowConstructorOptions } from 'electron'
import type { AccountGlassBounds } from '../shared/window-glass'
import type { MacToolbar } from './window-glass'

/** Keep text in a transparent child window so the parent glass samples only the page behind it. */
export function accountGlass(parent: BrowserWindow, toolbar: MacToolbar, kind: 'account' | 'player' = 'account') {
  const handle = parent.getNativeWindowHandle()
  let popup: BrowserWindow | undefined
  let frame: Electron.Rectangle | undefined
  function placeControls() {
    if (!popup || !frame || parent.isDestroyed()) return
    const origin = parent.getContentBounds()
    popup.setBounds({ ...frame, x: origin.x + frame.x, y: origin.y + frame.y })
  }
  function close() {
    const child = popup
    popup = undefined
    frame = undefined
    if (!parent.isDestroyed()) toolbar.setAccountGlass?.(handle, null, kind === 'player')
    if (child && !child.isDestroyed()) child.destroy()
  }
  function create(options: BrowserWindowConstructorOptions) {
    close()
    // The panel needs its own compositor above the glass, but mouse clicks must
    // leave the library key. showInactive alone only prevents activation on open.
    const child = new BrowserWindow({
      ...options, parent, type: 'panel', focusable: false, frame: false, transparent: true, backgroundColor: '#00000000',
      show: false, hasShadow: false, roundedCorners: false, resizable: false, skipTaskbar: true,
      fullscreenable: false, minimizable: false, maximizable: false, movable: false,
      webPreferences: { ...options.webPreferences, sandbox: true, nodeIntegration: false, contextIsolation: true, preload: undefined },
    })
    popup = child
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    child.webContents.on('will-navigate', event => event.preventDefault())
    child.once('closed', () => { if (popup === child) close() })
    return child.webContents
  }
  function position(bounds: AccountGlassBounds) {
    if (!popup || !bounds || ![bounds.x, bounds.y, bounds.width, bounds.height, bounds.radius].every(Number.isFinite)) return false
    const zoom = parent.webContents.getZoomFactor()
    const area = parent.getContentBounds()
    const x = Math.max(0, Math.round(bounds.x * zoom))
    const y = Math.max(0, Math.round(bounds.y * zoom))
    const width = Math.min(area.width - x, Math.round(bounds.width * zoom))
    const height = Math.min(area.height - y, Math.round(bounds.height * zoom))
    if (width < 1 || height < 1) return false
    const radius = Math.min(width / 2, height / 2, Math.max(0, bounds.radius * zoom))
    frame = { x, y, width, height }
    if (!toolbar.setAccountGlass?.(handle, { ...frame, radius, detail: kind === 'player' && bounds.detail === true }, kind === 'player')) return false
    placeControls()
    if (popup.webContents.getZoomFactor() !== zoom) popup.webContents.setZoomFactor(zoom)
    if (!popup.isVisible()) popup.showInactive()
    return true
  }
  // The parent receives native key events while the non-activating form is open.
  // Forward only form navigation; application shortcuts and IME remain with the key window.
  const formKeys = new Set(['Tab', 'Space', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageDown', 'PageUp'])
  parent.webContents.on('before-input-event', (event, input) => {
    if (kind !== 'account' || !popup?.isVisible() || input.isComposing || input.control || input.meta || input.alt || !formKeys.has(input.code)) return
    event.preventDefault()
    popup.webContents.sendInputEvent({
      type: input.type === 'keyUp' ? 'keyUp' : 'keyDown',
      keyCode: input.code === 'Space' ? ' ' : input.code.replace(/^Arrow/, ''),
      modifiers: input.shift ? ['shift'] : [],
    })
  })
  parent.on('move', placeControls)
  parent.on('resize', placeControls)
  parent.webContents.on('did-start-navigation', details => {
    if (details.isMainFrame && !details.isSameDocument) close()
  })
  parent.once('closed', close)
  return { create, position, close }
}
