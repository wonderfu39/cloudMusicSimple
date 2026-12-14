<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { GripVertical } from 'lucide-vue-next'
import type { Song } from '../shared/music'
import CoverArt from './CoverArt.vue'
import { useScrollFollow } from './scroll-follow'
import { queueRowHeight as rowHeight } from './player-feedback'

const props = defineProps<{
  queue: Song[]
  currentIndex: number
  reducedMotion: boolean
  revision?: string
  move?: (from: number, to: number, queueVersion: string) => Promise<boolean>
}>()
const emit = defineEmits<{ select: [index: number, track: Song] }>()
const list = ref<HTMLOListElement>()
const { following, browse, onWheel, onTouchStart, onTouchMove, onScrollKey } = useScrollFollow(list)
const overscan = 3
const first = ref(0)
const last = ref(13)
const visibleTracks = computed(() => props.queue.slice(first.value, last.value))
const trailingRows = computed(() => Math.max(0, props.queue.length - last.value))
let observer: ResizeObserver | undefined
let frame = 0

function updateRange() {
  const element = list.value
  if (!element) return
  const { scrollTop, clientHeight } = element
  const length = props.queue.length
  const start = Math.min(length, Math.max(0, Math.floor(scrollTop / rowHeight) - overscan))
  const end = Math.min(length, Math.ceil((scrollTop + clientHeight) / rowHeight) + overscan)
  // The native queue lives in another document with its own focus and constructors.
  const active = element.ownerDocument.activeElement as HTMLElement | null
  if (active?.matches('button[data-queue-index]') && element.contains(active)) {
    const index = Number(active.dataset.queueIndex)
    // Keep keyboard focus in the queue if scrolling unmounts the focused button.
    if (index < start || index >= end) element.focus({ preventScroll: true })
  }
  first.value = start
  last.value = end
}

function onScroll() {
  if (frame) return
  frame = requestAnimationFrame(() => { frame = 0; updateRange() })
}

function centerCurrent(animate = false) {
  const element = list.value
  if (!element) return
  if (following.value && props.currentIndex >= 0) {
    const top = (props.currentIndex + 0.5) * rowHeight - element.clientHeight / 2
    // Jump across distant ranges so a large selection change does not render each row in between.
    const smooth = animate && !props.reducedMotion && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      && Math.abs(top - element.scrollTop) <= element.clientHeight
    element.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'instant' })
  }
  updateRange()
}

async function resumeFollowing() {
  following.value = true
  centerCurrent()
  await nextTick()
  // The return button disappears; keep keyboard focus on the newly rendered current row.
  list.value?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus({ preventScroll: true })
}

const drag = ref<{ pointer: number; from: number; to: number; revision: string }>()
let dragFrame = 0
let pointerY = 0

function cancelDrag() {
  const pending = drag.value
  if (!pending) return false
  drag.value = undefined
  cancelAnimationFrame(dragFrame)
  dragFrame = 0
  if (list.value?.hasPointerCapture(pending.pointer)) list.value.releasePointerCapture(pending.pointer)
  return true
}
defineExpose({ cancelDrag })

function startDrag(event: PointerEvent, from: number) {
  if (!props.revision || !list.value || event.button || drag.value) return
  event.preventDefault()
  // Capture on the stable viewport. The original grip may unmount halfway through a long drag.
  list.value.setPointerCapture(event.pointerId)
  drag.value = { pointer: event.pointerId, from, to: from, revision: props.revision }
  pointerY = event.clientY
}

function updateDrag() {
  dragFrame = 0
  const element = list.value
  if (!element || !drag.value) return
  const y = pointerY - element.getBoundingClientRect().top
  const edge = Math.min(32, element.clientHeight / 3)
  const velocity = y < edge ? y - edge : Math.max(0, y - element.clientHeight + edge)
  const before = element.scrollTop
  if (velocity) {
    browse(velocity)
    element.scrollTop += Math.sign(velocity) * Math.min(14, Math.ceil(Math.abs(velocity) / 2))
    if (before !== element.scrollTop) dragFrame = requestAnimationFrame(updateDrag)
  }
  drag.value.to = Math.max(0, Math.min(props.queue.length - 1, Math.floor((element.scrollTop + y) / rowHeight)))
}

function dragOver(event: PointerEvent) {
  if (event.pointerId !== drag.value?.pointer) return
  pointerY = event.clientY
  if (!dragFrame) dragFrame = requestAnimationFrame(updateDrag)
}

function drop(event: PointerEvent) {
  if (!drag.value || drag.value.pointer !== event.pointerId) return
  pointerY = event.clientY
  cancelAnimationFrame(dragFrame)
  updateDrag()
  const { from, to, revision } = drag.value
  cancelDrag()
  if (from !== to) void moveRow(from, to, revision)
}

async function moveRow(from: number, to: number, revision: string, keyboard = false) {
  const song = props.queue[from]
  if (!await props.move?.(from, to, revision)) return
  await nextTick()
  const element = list.value
  // A different command can replace the queue while the move is in flight.
  if (!element || props.revision === revision || props.queue[to]?.id !== song?.id) return
  if (keyboard) element.querySelector<HTMLButtonElement>('[data-queue-index="' + to + '"]')?.focus()
  if (props.reducedMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  // Only the displaced neighbours travel a row. Land the moved song at its
  // destination even for a drag across thousands of unmounted virtual rows.
  const delta = Math.sign(to - from) * rowHeight
  for (const button of element.querySelectorAll<HTMLElement>('[data-queue-index]')) {
    const index = Number(button.dataset.queueIndex)
    if (index < Math.min(from, to) || index > Math.max(from, to)) continue
    const start = index === to
      ? { opacity: .48, transform: 'scale(.985)' }
      : { opacity: 1, transform: 'translateY(' + delta + 'px)' }
    button.parentElement?.animate([start, { opacity: 1, transform: 'none' }], {
      duration: 180, easing: 'cubic-bezier(.22,.76,.28,1)',
    })
  }
}

async function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && cancelDrag()) {
    event.preventDefault()
    return
  }
  const row = event.target as HTMLElement
  if (props.revision && props.move && event.altKey && !event.isComposing &&
      row.matches('[data-queue-index]') && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
    event.preventDefault()
    const from = Number(row.dataset.queueIndex)
    const to = from + (event.key === 'ArrowUp' ? -1 : 1)
    if (to < 0 || to >= props.queue.length || event.repeat) return
    await moveRow(from, to, props.revision, true)
    return
  }
  onScrollKey(event)
  const element = list.value
  if (!element || event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return
  const step = event.shiftKey ? -1 : 1
  let target: number
  if (event.target === element) {
    target = event.shiftKey
      ? Math.ceil((element.scrollTop + element.clientHeight) / rowHeight) - 1
      : Math.floor(element.scrollTop / rowHeight)
  } else if ((event.target as HTMLElement)?.matches('button[data-queue-index]')) {
    target = Number((event.target as HTMLElement).dataset.queueIndex) + step
  } else return
  if (target < 0 || target >= props.queue.length) return
  const top = target * rowHeight
  // Tabbing within the visible rows keeps following until focus needs to scroll the queue.
  if (top < element.scrollTop || top + rowHeight > element.scrollTop + element.clientHeight) browse(step)
  if (event.target !== element && target >= first.value && target < last.value) return

  // Render the next row before moving focus past a virtual window boundary.
  event.preventDefault()
  element.scrollTop = step > 0 ? Math.max(element.scrollTop, top + rowHeight - element.clientHeight) : Math.min(element.scrollTop, top)
  updateRange()
  await nextTick()
  element.querySelector<HTMLButtonElement>(`[data-queue-index="${target}"]`)?.focus({ preventScroll: true })
}

watch(() => props.revision, cancelDrag)
watch(() => props.queue, updateRange, { flush: 'post' })
watch([() => props.currentIndex, () => props.queue[props.currentIndex]?.id], () => centerCurrent(true), { flush: 'post' })

onMounted(() => {
  centerCurrent()
  // The owner may change as the panel is attached. Recenter after its final cap is known.
  observer = new ResizeObserver(() => centerCurrent())
  if (list.value) observer.observe(list.value)
})

onBeforeUnmount(() => {
  cancelDrag()
  observer?.disconnect()
  cancelAnimationFrame(frame)
})
</script>

<template>
  <button v-if="!following && currentIndex >= 0" type="button" class="return-track" @click="resumeFollowing">定位当前歌曲</button>
  <ol ref="list" tabindex="-1" :style="{ '--queue-row-height': rowHeight + 'px' }" @scroll.passive="onScroll" @keydown="onKey"
    @pointermove="dragOver" @pointerup="drop" @pointercancel="cancelDrag" @lostpointercapture="cancelDrag"
    @wheel.passive="onWheel" @touchstart.passive="onTouchStart" @touchmove.passive="onTouchMove">
    <li v-if="first" role="presentation" aria-hidden="true" :style="{ height: first * rowHeight + 'px' }"></li>
    <li v-for="(track, offset) in visibleTracks" :key="track.id + '-' + (first + offset)" :class="{
        current: first + offset === currentIndex,
        reorderable: revision && queue.length > 1,
        dragging: drag?.from === first + offset,
        'drop-before': drag && drag.to === first + offset && drag.to < drag.from,
        'drop-after': drag && drag.to === first + offset && drag.to > drag.from,
      }"
      :aria-posinset="first + offset + 1" :aria-setsize="queue.length">
      <button class="queue-item" :aria-keyshortcuts="revision ? 'Alt+ArrowUp Alt+ArrowDown' : undefined" :data-queue-index="first + offset" :aria-label="'播放 ' + track.title" :aria-current="first + offset === currentIndex ? 'true' : undefined"
        @click="emit('select', first + offset, track)">
        <CoverArt :artwork="track.artwork" eager />
        <span><strong>{{ track.title }}</strong><small>{{ track.artist }}</small></span>
        <span v-if="first + offset === currentIndex" class="queue-status">当前</span>
      </button>
      <span v-if="revision && queue.length > 1" class="queue-grip" aria-hidden="true" title="拖动排序，或选中后按 ⌥↑ / ⌥↓"
        @pointerdown="startDrag($event, first + offset)"><GripVertical :size="16" /></span>
    </li>
    <li v-if="trailingRows" role="presentation" aria-hidden="true" :style="{ height: trailingRows * rowHeight + 'px' }"></li>
  </ol>
</template>

<style scoped>
/* The insertion indicator must not change the virtual row height or its index calculation. */
.reorderable { display: flex; align-items: center; }
.reorderable .queue-item { min-width: 0; flex: 1; }
.queue-grip { width: 28px; height: 36px; display: grid; place-items: center; cursor: grab; touch-action: none; color: var(--muted); }
.queue-grip:hover { color: var(--ink); }
.dragging { opacity: .55; }
.drop-before { box-shadow: inset 0 2px var(--brand-ink, var(--brand)); }
.drop-after { box-shadow: inset 0 -2px var(--brand-ink, var(--brand)); }
/* Match the title line inside the queue panel's header padding without changing the list height. */
.return-track { position: absolute; inset-inline-end: 13px; top: 13px; display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border: 0; border-radius: var(--radius-icon); background: var(--brand-soft); color: var(--brand-ink, var(--brand)); font-size: 13px; }
.return-track:hover { background: var(--hover); }
</style>
