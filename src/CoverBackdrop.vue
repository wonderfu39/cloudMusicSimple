<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{ src: string }>()
const current = ref('')
const previous = ref('')
let timer = 0

// Keep the last decoded backdrop until the replacement is ready. The pending
// image is keyed by URL so rapid skips remove obsolete requests and load handlers.
function reveal(url: string, failed = false) {
  if (url !== props.src) return
  // A failed replacement fades to the neutral background, never to a broken image.
  const next = failed ? '' : url
  if (next === current.value) return
  window.clearTimeout(timer)
  previous.value = current.value
  current.value = next
  timer = window.setTimeout(() => { previous.value = '' }, 480)
}

watch(() => props.src, url => {
  // Returning during A → B reuses A's decoded DOM node. It won't fire load again.
  if (!url || url === previous.value) reveal(url)
})
onBeforeUnmount(() => window.clearTimeout(timer))
</script>

<template>
  <div class="album-atmosphere" aria-hidden="true">
    <img v-for="url in [...new Set([previous, current, src].filter(Boolean))]" :key="url" alt=""
      :class="{ visible: current === url, leaving: previous === url }" :src="url" decoding="async"
      @load="reveal(url)" @error="reveal(url, true)" />
  </div>
</template>

<style scoped>
/* This is the cover artwork itself. Only AppKit supplies the foreground glass. */
.album-atmosphere { position: absolute; inset: -4%; pointer-events: none; opacity: .8; }
.album-atmosphere img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover;
  filter: blur(40px) saturate(1.2) brightness(.52); transform: scale(1.06); opacity: 0; }
.album-atmosphere .visible { opacity: 1; z-index: 1; }
@media (prefers-reduced-motion: no-preference) {
  .album-atmosphere .visible, .album-atmosphere .leaving { transition: opacity .45s ease-in-out; }
}
</style>
