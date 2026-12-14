<script setup lang="ts">
import { Music2 } from 'lucide-vue-next'
import { useArtworkLayers } from './artwork-layers'

const props = defineProps<{ src: string; alt: string; large?: boolean }>()
const emit = defineEmits<{ error: [event: Event] }>()
const duration = props.large ? 220 : 160
const { current, underlay, urls, loaded } = useArtworkLayers(() => props.src, duration, 360)
</script>

<template>
  <Music2 v-if="!current" class="pending-artwork" :size="large ? 64 : 19" aria-hidden="true" />
  <!-- Only the requested image can become the next cover flight's handoff. -->
  <img v-for="(url, index) in urls" :key="url" class="artwork-layer" :src="url" :alt="url === src ? alt : ''"
    :class="{ 'outgoing-cover': url !== src, visible: current === url, underlay: underlay.includes(url), blending: index > 0 || !current }"
    :style="{ '--blend-duration': duration + 'ms' }" fetchpriority="high" decoding="async"
    @load="loaded" @error="url === src && emit('error', $event)" />
</template>
