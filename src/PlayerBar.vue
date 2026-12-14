<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { bridgeCover, detailLeg, detailMotion, prepareCover, rememberCover, takeCover, visibleCover, type CoverEntry } from './detail-entry'
import { AudioLines, Captions, Heart, ListMusic, LoaderCircle, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume1, Volume2, VolumeX, X } from 'lucide-vue-next'
import { useFullscreenTransport } from './fullscreen-transport'
import { useOverlayGlass } from './overlay-glass'
import { likeFeedback, queueRowHeight, revealContent, useMenuMotion } from './player-feedback'
import CoverArt from './CoverArt.vue'
import PlaybackQueue from './PlaybackQueue.vue'
import { prefersReducedMotion, soundQualities, soundQualityLabels, type ChorusSegment, type PlayMode, type Song, type SoundQuality } from '../shared/music'
import { usePlayerVolume } from './player-volume'
import { activeLineIndex } from '../shared/lyrics'
import type { Lyrics } from '../shared/music'
import { useMusic } from './store'

const props = defineProps<{ nativePlayer?: boolean, detail?: boolean, fullscreen?: boolean }>()
const emit = defineEmits<{ playerInteraction: [] }>()
const playerAnchor = ref<HTMLElement>()
const footer = ref<HTMLElement>()
const store = useMusic()
const mac = window.desktopWindow?.usesCustomTitleBar === false
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const allowMotion = () => !prefersReducedMotion(store.preferences, reduced.matches)
const queueOpen = ref(false)
const playbackQueue = ref<InstanceType<typeof PlaybackQueue>>()
function moveTrack(from: number, to: number, queueVersion: string) {
  return store.act({ type: 'move', from, to, queueVersion })
}
const { available: volumeAvailable, level: volumeLevel, adjust: adjustVolume } = usePlayerVolume()
const volumeOpen = ref(false)
const volumeGroup = ref<HTMLElement>()
const volumeButton = ref<HTMLButtonElement>()
const volumeRange = ref<HTMLInputElement>()

async function showVolume(open: boolean) {
  queueOpen.value = qualityOpen.value = false
  volumeOpen.value = open
  await nextTick()
  restoreControl(open ? volumeRange.value : volumeButton.value)
}
watch(volumeOpen, (open, _, cleanup) => {
  if (mac && volumeGroup.value && allowMotion()) cleanup(revealContent(volumeGroup.value, open ? 8 : -4, 0))
}, { flush: 'post' })

const recentReader = mac ? window.desktopPlayback?.recent : undefined
const showRecent = ref(false)
const recentReady = ref(false)
const recent = shallowRef<Song[]>([])
const confirmingClear = ref(false)
let recentRequest = 0

async function refreshRecent(clear = false) {
  const request = ++recentRequest
  const tracks = await recentReader?.(clear).catch(() => [])
  if (request !== recentRequest || !showRecent.value) return
  recent.value = tracks ?? []
  recentReady.value = true
}

const queuePanel = ref<HTMLElement>()
const queueButton = ref<HTMLButtonElement>()
const qualityOpen = ref(false)
const qualityPanel = ref<HTMLElement>()
const qualityButton = ref<HTMLButtonElement>()
const qualityMenuStyle = ref<Record<string, string>>({})
const menuAnchor = ref<HTMLElement>()
const requested = computed(() => queueOpen.value ? 'queue' : qualityOpen.value ? 'quality' : undefined)
const { shown, scale } = useMenuMotion(requested, computed(() => Boolean(props.nativePlayer)), allowMotion)

// The native menu is pinned by its bottom edge. Reserve the taller tab so the
// tab buttons don't jump away from the pointer while the history IPC resolves.
const queueStyle = computed(() => recentReader
  ? { '--queue-space': Math.max(1, store.playback.queue.length, recent.value.length) * queueRowHeight + 'px' }
  : undefined)
// Preserve the visible tab through the closing animation, but invalidate a
// destructive confirmation immediately and never resurrect history on logout.
watch([shown, () => store.authenticated], () => {
  ++recentRequest
  showRecent.value = confirmingClear.value = false
  recentReady.value = false
  recent.value = []
})
watch([queueOpen, showRecent, () => store.playback.song?.id, () => store.playback.buffering], () => {
  confirmingClear.value = false
  if (queueOpen.value && showRecent.value) void refreshRecent()
  else ++recentRequest
})
watch([showRecent, recentReady], ([show, ready], _, cleanup) => {
  const list = queuePanel.value?.querySelector<HTMLElement>('ol, .queue-empty')
  if (!queueOpen.value || !list || !allowMotion() || (show && !ready)) return
  cleanup(revealContent(list, show ? 8 : -8, 0))
}, { flush: 'post' })

function triggerX() {
  const button = shown.value === 'queue' ? queueButton.value : qualityButton.value
  const rect = button?.getBoundingClientRect()
  const offset = playerTarget.value ? playerAnchor.value?.getBoundingClientRect().left : 0
  return rect ? (offset ?? 0) + rect.left + rect.width / 2 : 0
}
const menuTarget = useOverlayGlass(
  computed(() => Boolean(props.nativePlayer && shown.value)),
  menuAnchor, computed(() => shown.value === 'quality' ? qualityPanel.value : queuePanel.value),
  () => {
    restoreControl(qualityOpen.value ? qualityButton.value : queueButton.value)
    qualityOpen.value = queueOpen.value = false
  }, 'menu', { scale, triggerX },
)
const notice = computed(() => store.playerError || store.likeError)
const canRest = computed(() => Boolean(props.fullscreen && props.detail && store.playback.playing &&
  !store.playback.buffering && !store.playerBusy && !shown.value && !volumeOpen.value && !notice.value))
const { over, resting, opacity } = useFullscreenTransport(canRest, allowMotion)
const playerTarget = useOverlayGlass(computed(() => Boolean(props.nativePlayer)), playerAnchor, footer, () => {
  qualityOpen.value = false
  queueOpen.value = false
}, 'player', undefined, opacity)
const noticeAnchor = ref<HTMLElement>()
const noticePanel = ref<HTMLElement>()
function dismissNotice() {
  store.playerError = ''
  store.likeError = ''
}
const noticeTarget = useOverlayGlass(computed(() => Boolean(props.nativePlayer && notice.value)),
  noticeAnchor, noticePanel, dismissNotice, 'notice')
const seek = ref<number>()
const desktopLyricsOpen = ref(false)
const canUseDesktopLyrics = Boolean(window.desktopLyrics)
let unsubscribeDesktopLyrics: (() => void) | undefined
const chorusSegments = shallowRef<ChorusSegment[]>([])
let chorusRequest = 0
const song = computed(() => store.playback.song)
const displayedSong = computed(() => store.pendingSong ?? song.value)
const caption = ref<HTMLElement>()
watch(() => displayedSong.value?.id, (id, _, cleanup) => {
  if (mac && id && caption.value && allowMotion()) cleanup(revealContent(caption.value, 0, 4))
}, { flush: 'post' })
const loadingSound = computed(() => Boolean(store.pendingSong) || store.playback.buffering === true)
const active = computed(() => store.playback.playing)
const position = computed(() => {
  if (store.pendingSong) return 0
  return Math.min(store.playback.duration, seek.value ?? store.position)
})
const time = (value: number) => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`
const hoverAt = ref<number>()
const hoverLyrics = shallowRef<Lyrics>()
let previewFor: string | undefined
const previewTime = computed(() => mac && !store.pendingSong ? seek.value ?? hoverAt.value : undefined)
const previewText = computed(() => {
  const lyrics = hoverLyrics.value
  if (previewTime.value === undefined) return ''
  const timestamp = time(previewTime.value)
  if (!lyrics?.timed) return timestamp
  const index = activeLineIndex(lyrics.lines, previewTime.value * 1000)
  return timestamp + (index < 0 ? '' : '  ' + lyrics.lines[index].text)
})

// Reuse the detail page cache and reserve no extra glass or windows for a scrub preview.
function previewSeek(event: PointerEvent) {
  const id = song.value?.id
  if (!mac || !id || store.pendingSong || !store.playback.duration || !store.authenticated) return
  const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect()
  if (!bounds.width) return
  const ratio = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width))
  hoverAt.value = ratio * store.playback.duration
  if (previewFor === id || store.preferences.performanceMode) return
  previewFor = id
  void store.loadLyrics(id).then(data => {
    if (previewFor === id) hoverLyrics.value = data
  }).catch(() => { /* Time alone remains useful for instrumental tracks and offline playback. */ })
}

watch([() => displayedSong.value?.id, () => store.authenticated, () => props.detail], () => {
  previewFor = undefined
  seek.value = hoverAt.value = undefined
  hoverLyrics.value = undefined
})

const liked = computed(() => Boolean(displayedSong.value && store.liked.has(displayedSong.value.id)))
const modeLabels: Record<PlayMode, string> = {
  loop: '列表循环',
  shuffle: '随机播放',
  'repeat-one': '单曲循环',
}
const modeLabel = computed(() => modeLabels[store.playback.mode])
const qualityLabel = computed(() => soundQualityLabels[store.preferences.soundQuality])
/** Keep markers inside the playable duration (trial clips can be shorter than the catalog length). */
const chorusMarks = computed(() => {
  const duration = store.playback.duration
  if (!duration || store.pendingSong) return []
  return chorusSegments.value
    .filter(segment => segment.start < duration)
    .map(segment => ({
      start: segment.start,
      startRatio: segment.start / duration,
    }))
})

const wrapper = ref<HTMLElement>()
let startBar: DOMRect | undefined
let expand: Animation | undefined
let leg = detailLeg(false)
let returning: { frame: HTMLElement; preview: NonNullable<CoverEntry['preview']>; songId?: string } | undefined

function warmDetail() {
  if (!mac) return
  void import('./NowPlayingPage.vue').catch(() => undefined)
  const cover = footer.value?.querySelector('.now-playing-link .cover-art')
  if (!returning && cover && allowMotion()) void prepareCover(visibleCover(cover))
}

async function captureCover() {
  // A second click mid-return must start at the visible image, not the hidden thumbnail.
  const cover = returning?.frame ?? footer.value?.querySelector('.now-playing-link .cover-art')
  const track = displayedSong.value
  if (!track || !cover || !allowMotion()) return
  let preview: CoverEntry['preview']
  if (!returning) preview = await prepareCover(visibleCover(cover))
  else if (returning.songId === track.id) preview = returning.preview
  if (!cover.isConnected || track.id !== displayedSong.value?.id) return
  const rect = cover.getBoundingClientRect()
  const origin = playerTarget.value && !returning ? playerAnchor.value?.getBoundingClientRect() : undefined
  rememberCover({ songId: track.id, x: rect.x + (origin?.x ?? 0), y: rect.y + (origin?.y ?? 0),
    width: rect.width, duration: leg.duration, preview })
}

// Capture before Vue commits either route, including browser Back and Escape.
const removeRouteGuard = useRouter().beforeResolve(async (to, from) => {
  if (!mac || !from.name || (to.name === 'now-playing') === (from.name === 'now-playing')) return
  const progress = expand?.effect?.getComputedTiming().progress
  leg = detailLeg(to.name === 'now-playing', progress == null ? undefined : leg.start + (leg.end - leg.start) * progress)
  if (to.name === 'now-playing') await captureCover()
  volumeOpen.value = queueOpen.value = qualityOpen.value = false
  startBar = wrapper.value?.getBoundingClientRect()
  wrapper.value?.classList.add('transport-morph')
})

let stopReturn: (() => void) | undefined
function returnCover(source: CoverEntry) {
  const target = footer.value?.querySelector<HTMLElement>('.now-playing-link .cover-art')
  if (!source.preview || !source.width || !target?.offsetWidth) return
  // Keep the motion on a stable frame. A track change can now replace its
  // contents without restarting the clock or snapping to the floating bar.
  const frame = document.createElement('div')
  frame.className = 'returning-cover'
  frame.setAttribute('aria-hidden', 'true')
  Object.assign(frame.style, {
    left: source.x + 'px', top: source.y + 'px', width: source.width + 'px', height: source.width + 'px',
  })
  const temporary = source.preview.classList.contains('outgoing-cover')
  source.preview.className = ''
  frame.append(source.preview)
  document.body.append(frame)
  returning = { frame, preview: source.preview, songId: temporary ? undefined : source.songId }
  target.style.opacity = '0'

  // Only copy a *replacement* thumbnail, and only after the native panel has
  // loaded it. A later song, reversal or completed flight invalidates the copy.
  async function refresh(event: Event) {
    const id = displayedSong.value?.id
    if (!id || !returning || returning.songId === id || !target) return
    const image = visibleCover(target)
    if (!image || event.target !== image) return
    const preview = await prepareCover(image)
    if (!preview || returning?.frame !== frame || displayedSong.value?.id !== id || image !== visibleCover(target)) return
    frame.replaceChildren(returning.preview, preview)
    returning = { frame, preview, songId: id }
    preview.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' })
  }
  target.addEventListener('load', refresh, true)
  // Measure once while the bar is at its final layout. Following the moving
  // panel during the flight would bend the path toward a different point every frame.
  const rect = target.getBoundingClientRect()
  const anchor = playerTarget.value ? playerAnchor.value?.getBoundingClientRect() : undefined
  const dx = rect.x + (anchor?.x ?? 0) - source.x
  const dy = rect.y + (anchor?.y ?? 0) - source.y
  const flight = frame.animate([
    { transform: 'translate(0px, 0px) scale(1)' },
    { transform: `translate(${dx}px, ${dy}px) scale(${rect.width / source.width})` },
  ], { ...detailMotion, duration: leg.duration })
  function finish() {
    flight.onfinish = null
    flight.cancel()
    target?.style.removeProperty('opacity')
    target?.removeEventListener('load', refresh, true)
    frame.remove()
    returning = undefined
    window.removeEventListener('resize', finish)
    stopReturn = undefined
  }
  stopReturn = finish
  flight.onfinish = () => {
    const preview = returning?.songId === displayedSong.value?.id ? returning?.preview : undefined
    finish()
    if (preview === source.preview) stopReturn = bridgeCover(target, preview)
  }
  window.addEventListener('resize', finish)
}
// Invalidate a landed thumbnail on the next selection, but let an active flight finish.
watch(() => displayedSong.value?.id, id => { if (!returning || !id) stopReturn?.() })

watch(() => props.detail, detail => {
  stopReturn?.()
  expand?.cancel()
  const start = startBar
  startBar = undefined
  const bar = wrapper.value
  if (!bar) return
  if (!start || !allowMotion()) { bar.classList.remove('transport-morph'); return }
  const end = bar.getBoundingClientRect()
  const frame = (progress: number) => {
    // Cap overshoot near the viewport edges and keep the attached glass on-screen.
    const mix = (a: number, b: number) => a + (b - a) * Math.min(1, progress) +
      Math.sign(b - a) * Math.min(9, Math.abs(b - a) * Math.max(0, progress - 1))
    return { left: Math.max(2, mix(start.left, end.left)) + 'px',
      right: Math.max(2, innerWidth - mix(start.right, end.right)) + 'px',
      bottom: Math.max(2, innerHeight - mix(start.bottom, end.bottom)) + 'px' }
  }
  if (!detail) {
    const source = takeCover(displayedSong.value?.id, true)
    if (source) returnCover(source)
  }
  // Both routes settle the glass on the same clock. Only the bar has a small rebound.
  expand = bar.animate([frame(0), { ...frame(1.018), offset: .96 }, frame(1)], { ...detailMotion, duration: leg.duration })
  expand.onfinish = () => bar.classList.remove('transport-morph')
}, { flush: 'post' })

function cyclePlayMode() {
  const mode = store.playback.mode
  const next = mode === 'loop' ? 'shuffle' : mode === 'shuffle' ? 'repeat-one' : 'loop'
  void store.act({ type: 'mode', mode: next })
}

async function togglePlayback() {
  if (song.value) await store.act({ type: active.value ? 'pause' : 'resume' })
}

function changePosition() {
  const value = seek.value
  if (value !== undefined) store.seekTo(value)
  seek.value = undefined
}

function seekChorus(start: number) {
  if (!song.value || store.playerBusy || !store.playback.duration) return
  store.seekTo(Math.min(start, store.playback.duration))
}

// Chorus markers stay hidden while loading. Fetch them only for the committed song.
watch([() => song.value?.id, () => store.authenticated], ([id, authenticated]) => {
  const request = ++chorusRequest
  chorusSegments.value = []
  if (!id || !authenticated) return
  void store.loadChorus(id).then(chorus => {
    if (request !== chorusRequest) return
    chorusSegments.value = chorus.segments
  }).catch(() => {
    // Missing chorus data is normal; keep the timeline clear instead of surfacing an error.
    if (request === chorusRequest) chorusSegments.value = []
  })
}, { immediate: true })

// The non-activating child receives mouse events while keyboard focus stays in the
// main window. Walk the real enabled controls in visual order and let Tab leave at either end.
let keyboardControl: HTMLElement | undefined
function markControl(control?: HTMLElement) {
  keyboardControl?.removeAttribute('data-keyboard-focus')
  keyboardControl = control
  control?.setAttribute('data-keyboard-focus', '')
  playerAnchor.value?.setAttribute('aria-label', control?.getAttribute('aria-label') ?? '音乐播放器')
}
function transportControls() {
  return Array.from(footer.value?.querySelectorAll<HTMLElement>('a[href], button:enabled, input:enabled') ?? [])
    .filter(control => control.getClientRects().length > 0)
}
function transportKey(event: KeyboardEvent) {
  if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return
  const controls = transportControls()
  const index = keyboardControl ? controls.indexOf(keyboardControl) : -1
  if (event.key === 'Tab') {
    const next = controls[index + (event.shiftKey ? -1 : 1)]
    if (!next) return
    markControl(next)
  } else if (keyboardControl?.matches('input[type="range"]')) {
    const range = keyboardControl as HTMLInputElement
    if (event.key === 'Home') range.value = range.min
    else if (event.key === 'End') range.value = range.max
    else if (['ArrowRight', 'ArrowUp'].includes(event.key)) range.stepUp()
    else if (['ArrowLeft', 'ArrowDown'].includes(event.key)) range.stepDown()
    else return
    range.dispatchEvent(new Event('input', { bubbles: true }))
    range.dispatchEvent(new Event('change', { bubbles: true }))
  } else if (event.key === 'Enter' || event.key === ' ') {
    if (!event.repeat) keyboardControl?.click()
  } else return
  event.preventDefault()
}
function restoreControl(control?: HTMLElement) {
  if (playerTarget.value) {
    playerAnchor.value?.focus({ preventScroll: true })
    markControl(control)
  } else control?.focus({ preventScroll: true })
}
function scrollLibrary(event: WheelEvent) {
  if (!playerTarget.value || event.ctrlKey || !event.deltaY) return
  const list = props.detail ? document.querySelector<HTMLElement>('.lyrics-viewport') : document.getElementById('main')
  if (!list) return
  event.preventDefault()
  // The native controls receive the gesture; let lyric following detach in the owner window.
  if (props.detail) list.dispatchEvent(new WheelEvent('wheel', { deltaY: event.deltaY, deltaX: event.deltaX, shiftKey: event.shiftKey }))
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? list.clientHeight : 1
  list.scrollTop += event.deltaY * unit
}

function outside(event: PointerEvent) {
  // Teleported controls belong to a second document and have a different Node constructor.
  const target = event.target as Node | null
  if (!target?.nodeType) return
  if (volumeOpen.value && !volumeGroup.value?.contains(target)) volumeOpen.value = false
  // Switching menus is one click. Closing on pointerdown would destroy the
  // shared document before the other button's click can reuse it.
  if (props.nativePlayer && (queueButton.value?.contains(target) || qualityButton.value?.contains(target))) return
  if (queueOpen.value && !queuePanel.value?.contains(target) && !queueButton.value?.contains(target)) {
    queueOpen.value = false
  }
  if (qualityOpen.value && !qualityPanel.value?.contains(target) && !qualityButton.value?.contains(target)) {
    qualityOpen.value = false
  }
}

/** Anchor the menu to the trigger so it stays above the quality button, not the window edge. */
function placeQualityMenu(width: number) {
  const button = qualityButton.value
  if (!button) return
  // Controls in the attached panel report coordinates relative to the bar.
  const origin = playerTarget.value ? playerAnchor.value?.getBoundingClientRect() : undefined
  const buttonRect = button.getBoundingClientRect()
  // Clear the whole player chrome; gap from the icon alone still sits on the bar.
  const playerRect = (button.closest('.player') ?? button).getBoundingClientRect()
  const gap = 12
  const left = Math.max(8, Math.min(
    (origin?.left ?? 0) + buttonRect.left + buttonRect.width / 2 - width / 2,
    window.innerWidth - width - 8,
  ))
  qualityMenuStyle.value = {
    left: `${Math.round(left)}px`,
    right: 'auto',
    bottom: `${Math.round(window.innerHeight - (origin?.top ?? playerRect.top) + gap)}px`,
  }
}

function positionQualityMenu() {
  if (!qualityOpen.value) return
  const panel = qualityPanel.value
  if (!panel) return
  // First paint can report 0 width; fall back to the CSS min-width so left is not button.right.
  placeQualityMenu(Math.max(panel.offsetWidth, 132))
}

function scheduleQualityMenuPosition() {
  // Wait for Vue to mount the panel, then for layout so offsetWidth is real.
  void nextTick(() => {
    requestAnimationFrame(() => {
      positionQualityMenu()
      requestAnimationFrame(positionQualityMenu)
    })
  })
}

async function focusMenu(kind: 'queue' | 'quality') {
  await nextTick()
  // Attaching the non-activating panel can reset focus to its first button.
  // Wait for the move and the virtual list's initial centering before selecting a row.
  if (menuTarget.value) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  if (requested.value !== kind) return
  const queue = kind === 'queue'
  const panel = queue ? queuePanel.value : qualityPanel.value
  const target = panel?.querySelector<HTMLElement>(queue ? '[aria-current="true"]' : '[aria-selected="true"]') ?? panel
  target?.focus({ preventScroll: true })
}

function toggleQueue(event: MouseEvent) {
  qualityOpen.value = false
  queueOpen.value = !queueOpen.value
  if (queueOpen.value && event.detail === 0) void focusMenu('queue')
}

function toggleQuality(event: MouseEvent) {
  queueOpen.value = false
  if (qualityOpen.value) {
    qualityOpen.value = false
    return
  }
  // Place it before the first paint so the open spring does not play off-screen.
  placeQualityMenu(132)
  qualityOpen.value = true
  scheduleQualityMenuPosition()
  if (event.detail === 0) void focusMenu('quality')
}

function moveQualityFocus(event: KeyboardEvent) {
  if (!menuTarget.value || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
  const options = Array.from(qualityPanel.value?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [])
  const index = options.indexOf(event.target as HTMLButtonElement)
  if (index < 0) return
  // Move focus only. Choosing a new quality can restart playback and needs explicit activation.
  const last = options.length - 1
  const next: Record<string, number> = { ArrowUp: Math.max(0, index - 1), ArrowDown: Math.min(last, index + 1), Home: 0, End: last }
  if (!Object.hasOwn(next, event.key)) return
  event.preventDefault()
  options[next[event.key]]?.focus()
}

async function chooseQuality(quality: SoundQuality) {
  qualityOpen.value = false
  await store.setSoundQuality(quality)
  restoreControl(qualityButton.value)
}

function closeOverlaysOnEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  // Let the IME consume Escape while composing without triggering overlay navigation.
  if (event.isComposing || event.keyCode === 229) {
    event.stopPropagation()
    return
  }
  if (playbackQueue.value?.cancelDrag()) {
    event.preventDefault()
    event.stopPropagation()
    return
  }
  if (volumeOpen.value) {
    event.preventDefault()
    event.stopPropagation()
    void showVolume(false)
    return
  }
  if (qualityOpen.value) {
    event.preventDefault()
    event.stopPropagation()
    qualityOpen.value = false
    restoreControl(qualityButton.value)
    return
  }
  if (!queueOpen.value) return
  // Capture Escape before the playback page handles it, even if focus has left the queue.
  event.preventDefault()
  event.stopPropagation()
  queueOpen.value = false
  restoreControl(queueButton.value)
}

function selectTrack(index: number, track: Song) {
  if (showRecent.value) void store.act({ type: 'play', ids: recent.value.map(song => song.id), start: track.id }, track)
  else void store.act({ type: 'select', index }, track)
}

async function toggleDesktopLyrics() {
  const desktop = window.desktopLyrics
  if (!desktop) return
  try {
    const state = desktopLyricsOpen.value ? await desktop.close() : await desktop.open()
    desktopLyricsOpen.value = state.open
  } catch { /* The button stays available if the native window is being restored. */ }
}

onMounted(() => {
  document.addEventListener('pointerdown', outside)
  window.addEventListener('keydown', closeOverlaysOnEscape, true)
  window.addEventListener('resize', positionQualityMenu)
  const desktop = window.desktopLyrics
  if (!desktop) return
  unsubscribeDesktopLyrics = desktop.onStateChanged(state => { desktopLyricsOpen.value = state.open })
  void desktop.getState().then(state => { desktopLyricsOpen.value = state.open }).catch(() => undefined)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', outside)
  window.removeEventListener('keydown', closeOverlaysOnEscape, true)
  window.removeEventListener('resize', positionQualityMenu)
  expand?.cancel()
  stopReturn?.()
  removeRouteGuard()
  unsubscribeDesktopLyrics?.()
})
</script>

<template>
  <!-- The anchors remain in parent coordinates even when controls are in a child window. -->
  <div v-if="nativePlayer && shown" :key="shown" ref="menuAnchor" class="menu-anchor" :data-detail="detail"
    :class="shown === 'quality' ? 'quality-menu' : 'queue-panel'" :style="shown === 'quality' ? qualityMenuStyle : undefined" aria-hidden="true" />
  <Teleport :to="menuTarget || 'body'" :disabled="!menuTarget">
  <Transition name="panel-up" :css="!nativePlayer">
  <div v-if="shown === 'queue'" :inert="!queueOpen" id="playback-queue" ref="queuePanel" class="queue-panel glass" :style="queueStyle" role="region" aria-label="播放队列" tabindex="-1">
    <div v-if="recentReader" class="queue-title queue-switch">
      <button type="button" :aria-pressed="!showRecent" @click="showRecent = false">播放队列 <small>{{ store.playback.queue.length }}</small></button>
      <button type="button" :aria-pressed="showRecent" @click="showRecent = true">最近播放</button>
      <button v-if="showRecent && recent.length" class="clear-recent" type="button"
        @click="confirmingClear ? refreshRecent(true) : confirmingClear = true">{{ confirmingClear ? '确认清空' : '清空' }}</button>
    </div>
    <div v-else class="queue-title"><strong>播放队列 <small>{{ store.playback.queue.length }} 首</small></strong></div>
    <template v-if="showRecent">
      <p v-if="!recentReady" class="queue-empty" role="status" aria-busy="true" aria-label="正在读取最近播放"></p>
      <p v-else-if="!recent.length" class="queue-empty">还没有播放记录</p>
      <PlaybackQueue v-else :queue="recent" :current-index="-1" :reduced-motion="store.preferences.performanceMode" @select="selectTrack" />
    </template>
    <p v-else-if="!store.playback.queue.length" class="queue-empty">播放歌曲或把它加入队列</p>
    <PlaybackQueue v-else ref="playbackQueue" :revision="mac && !store.playback.heart ? store.playback.queueVersion : undefined"
      :move="moveTrack" :queue="store.playback.queue" :current-index="store.playback.index" :reduced-motion="store.preferences.performanceMode" @select="selectTrack" />
  </div>
  </Transition>
  <Transition name="panel-up" :css="!nativePlayer">
  <div v-if="shown === 'quality'" :inert="!qualityOpen" id="sound-quality-menu" ref="qualityPanel" class="quality-menu glass" role="listbox" aria-label="播放音质" :style="menuTarget ? undefined : qualityMenuStyle" @keydown="moveQualityFocus">
    <button
      v-for="quality in soundQualities"
      :key="quality"
      type="button"
      role="option"
      class="quality-option"
      :aria-selected="store.preferences.soundQuality === quality"
      @click="chooseQuality(quality)"
    >{{ soundQualityLabels[quality] }}</button>
  </div>
  </Transition>
  </Teleport>
  <div ref="wrapper" class="player-wrapper" :class="{ resting }" :style="opacity < 1 && !playerTarget ? { opacity } : undefined">
    <div v-if="nativePlayer && notice" ref="noticeAnchor" class="notice-anchor" :data-detail="detail" aria-hidden="true" />
    <Teleport :to="noticeTarget || 'body'" :disabled="!noticeTarget">
    <div v-if="notice" ref="noticePanel" class="player-notice glass" role="status">
      {{ notice }}
      <button class="icon-button" aria-label="关闭提示" @click="dismissNotice"><X :size="16" /></button>
    </div>
    </Teleport>
    <div v-if="nativePlayer" ref="playerAnchor" class="player-anchor" :data-detail="detail" :tabindex="playerTarget ? 0 : -1" role="group" aria-label="音乐播放器"
      @focus="markControl(transportControls()[0])" @blur="markControl()" @keydown="transportKey" :style="playerTarget ? undefined : { position: 'absolute', inset: '0', pointerEvents: 'none' }" />
    <Teleport :to="playerTarget || 'body'" :disabled="!playerTarget">
    <footer ref="footer" @pointerenter="over = true" @pointerleave="over = false" @wheel="scrollLibrary" @pointerdown="outside($event); emit('playerInteraction')" class="player glass" :class="{ 'detail-player': detail }" aria-label="音乐播放器">
      <div v-if="!detail" class="now-playing">
        <RouterLink @pointerenter="warmDetail" @focus="warmDetail" class="now-playing-link" :to="{ name: 'now-playing' }" aria-label="打开播放页" title="打开播放页">
          <CoverArt :artwork="displayedSong?.artwork" priority :animate="mac && allowMotion()" />
          <div ref="caption"><strong>{{ displayedSong?.title ?? '暂无播放' }}</strong>
            <small v-if="loadingSound" class="loading-sound" role="status">{{ displayedSong?.artist }} 正在加载音源…</small>
            <small v-else-if="previewText" class="seek-preview">{{ previewText }}</small>
            <small v-else>{{ displayedSong?.artist ?? '选择一首歌开始' }}</small>
          </div>
        </RouterLink>
      </div>
      <span v-else-if="previewText" class="seek-preview">{{ previewText }}</span>
      <div class="transport">
        <div class="transport-buttons">
          <button class="icon-button" aria-label="上一首" :disabled="!song || store.playerBusy" @click="store.act({ type: 'previous' })"><SkipBack :size="19" fill="currentColor" /></button>
          <button class="round-play" :aria-label="loadingSound ? '正在加载音源' : active ? '暂停' : '播放'" :disabled="(!song && !loadingSound) || store.playerBusy" @click="togglePlayback">
            <LoaderCircle v-if="loadingSound" :size="20" class="player-spinner" /><Pause v-else-if="active" :size="20" fill="currentColor" /><Play v-else :size="19" fill="currentColor" />
          </button>
          <button class="icon-button" aria-label="下一首" :disabled="!store.playback.queue.length || store.playerBusy" @click="store.act({ type: 'next' })"><SkipForward :size="19" fill="currentColor" /></button>
        </div>
        <div class="timeline">
          <span :class="{ 'preview-time': previewTime !== undefined }">{{ time(previewTime ?? position) }}</span>
          <div class="timeline-slider" @pointerenter="previewSeek" @pointermove="previewSeek" @pointerleave="hoverAt = undefined" @pointercancel="hoverAt = undefined; seek = undefined">
            <button
              v-for="(mark, index) in chorusMarks"
              :key="'mark-' + index"
              type="button"
              class="chorus-mark"
              :style="{ left: `${mark.startRatio * 100}%` }"
              :aria-label="`跳到副歌 ${time(mark.start)}`"
              :title="`副歌 ${time(mark.start)}`"
              :disabled="!song || store.playerBusy"
              @pointerdown.stop
              @click.stop="seekChorus(mark.start)"
            ></button>
            <input aria-label="播放进度" type="range" min="0" :max="store.playback.duration || 1" step="0.1" :value="position" :disabled="!song || !store.playback.duration || store.playerBusy"
              :style="{ '--range-ratio': String(store.playback.duration ? position / store.playback.duration : 0) }"
              @input="seek = Number(($event.target as HTMLInputElement).value)" @change="changePosition" />
          </div>
          <span>{{ time(store.pendingSong?.duration ?? store.playback.duration) }}</span>
        </div>
      </div>
      <div ref="volumeGroup" class="player-actions" :class="{ 'has-volume': volumeAvailable }">
        <template v-if="volumeOpen">
          <button class="icon-button" :aria-label="volumeLevel ? '静音' : '取消静音'" @click="adjustVolume('mute')">
            <VolumeX v-if="!volumeLevel" :size="18" /><Volume2 v-else :size="18" />
          </button>
          <input ref="volumeRange" type="range" min="0" max="100" step="1" :value="volumeLevel"
            aria-label="播放器音量" :aria-valuetext="volumeLevel + '%'" :style="{ '--range-ratio': String(volumeLevel / 100) }"
            @input="adjustVolume(Number(($event.target as HTMLInputElement).value))" />
          <span class="volume-value">{{ volumeLevel }}%</span>
          <button class="icon-button" aria-label="收起音量" @click="showVolume(false)"><X :size="17" /></button>
        </template>
        <template v-else>
        <button v-if="displayedSong && store.authenticated" class="icon-button like-button" :aria-pressed="liked" :aria-label="(liked ? '取消喜欢 ' : '喜欢 ') + displayedSong.title" @click="likeFeedback($event, store.preferences); store.setLiked(displayedSong.id, !liked)"><Heart :size="18" :fill="liked ? 'currentColor' : 'none'" /></button>
        <button v-if="canUseDesktopLyrics" class="icon-button desktop-lyrics-button" :aria-pressed="desktopLyricsOpen" :aria-label="desktopLyricsOpen ? '关闭桌面歌词' : '开启桌面歌词'" :title="desktopLyricsOpen ? '关闭桌面歌词' : '开启桌面歌词'" @click="toggleDesktopLyrics"><Captions :size="18" /></button>
        <button ref="qualityButton" class="icon-button quality-button" :aria-expanded="qualityOpen" :aria-controls="qualityOpen ? 'sound-quality-menu' : undefined" :aria-label="`播放音质：${qualityLabel}`" :title="`播放音质：${qualityLabel}`" @click="toggleQuality"><AudioLines :size="18" /></button>
        <button class="icon-button mode-button" :aria-label="`播放模式：${modeLabel}`" :title="`播放模式：${modeLabel}`" @click="cyclePlayMode"><Repeat1 v-if="store.playback.mode === 'repeat-one'" :size="18" /><Shuffle v-else-if="store.playback.mode === 'shuffle'" :size="18" /><Repeat v-else :size="18" /></button>
        <button v-if="volumeAvailable" ref="volumeButton" class="icon-button volume-button" aria-label="调节音量"
          :title="'播放器音量 ' + volumeLevel + '%  ⌘↑ / ⌘↓'" @click="showVolume(true)">
          <VolumeX v-if="!volumeLevel" :size="18" /><Volume1 v-else-if="volumeLevel <= 50" :size="18" /><Volume2 v-else :size="18" />
        </button>
        <button ref="queueButton" class="icon-button queue-button" :aria-pressed="queueOpen" :aria-controls="queueOpen ? 'playback-queue' : undefined" aria-label="播放队列" @click="toggleQueue"><ListMusic :size="18" /></button>
        </template>
      </div>
    </footer>
    </Teleport>
  </div>
</template>
