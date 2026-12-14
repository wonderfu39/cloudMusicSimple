<script setup lang="ts">
import { useArtworkLayers } from './artwork-layers'

const props = defineProps<{ src: string }>()
const duration = 450
const { current, underlay, urls, loaded, failed } = useArtworkLayers(() => props.src, duration, 1000)
</script>

<template>
  <div class="album-atmosphere" aria-hidden="true" :style="{ '--blend-duration': duration + 'ms' }">
    <img v-for="url in urls" :key="url" class="artwork-layer blending" alt=""
      :class="{ visible: current === url, underlay: underlay.includes(url) }"
      :src="url" decoding="async" @load="loaded" @error="url === src && failed()" />
  </div>
</template>

<style scoped>
/* This is the cover artwork itself. Only AppKit supplies the foreground glass. */
.album-atmosphere { position: absolute; inset: -4%; pointer-events: none; opacity: .8; }
.album-atmosphere img { filter: blur(40px) saturate(1.2) brightness(.52); transform: scale(1.06); }
</style>
