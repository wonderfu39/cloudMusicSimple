<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { playbackPosition, type LyricWord } from '../shared/music'
import { syncLyricWord } from './lyric-progress'
import { useMusic } from './store'

const props = defineProps<{ words: LyricWord[] }>()
const store = useMusic()
const row = ref<HTMLElement>()
let animations: Array<{ animation: Animation; endMs: number }> = []

// Only the active row owns animations. The system clock interpolates between mpv samples,
// so no per-frame Vue updates, timers or layout measurements are needed.
function synchronize() {
  if (!store.playbackVisible) {
    for (const { animation } of animations) animation.pause()
    return
  }
  const playback = store.playback
  const position = playbackPosition(playback, Date.now()) * 1000
  const running = playback.playing && !playback.buffering && !store.pendingSong
  for (const { animation, endMs } of animations) syncLyricWord(animation, position, endMs, running)
}

function clear() {
  for (const { animation } of animations) animation.cancel()
  animations = []
}

function prepare() {
  clear()
  if (!row.value) return
  animations = Array.from(row.value.children, (element, index) => {
    const word = props.words[index]
    const animation = element.animate([{ backgroundSize: '0% 100%' }, { backgroundSize: '100% 100%' }],
      { duration: word.durationMs, delay: word.startMs, fill: 'both' })
    animation.pause()
    return { animation, endMs: word.startMs + word.durationMs }
  })
  synchronize()
}

onMounted(prepare)
watch(() => props.words, prepare, { flush: 'post' })
watch([() => store.playback, () => store.pendingSong], synchronize)
watch(() => store.playbackVisible, visible => {
  // On return the sampler sends a fresh position. Until then a pause or a seek
  // from the menu bar could make the old playback timestamp misleading.
  if (!visible) synchronize()
})
onBeforeUnmount(clear)
</script>

<template>
  <span ref="row" class="timed-lyric"><span v-for="(word, i) in words" :key="i">{{ word.text }}</span></span>
</template>

<style scoped>
/* Inline spans retain natural wrapping, including words split across two visual lines. */
.timed-lyric > span {
  color: transparent;
  /* Inherited text shadows paint over clipped text, darkening the completed words. */
  text-shadow: none;
  background: linear-gradient(white, white) left center / 0% 100% no-repeat rgba(255, 255, 255, .58);
  background-clip: text;
}
@media (prefers-reduced-motion: reduce), (forced-colors: active) {
  .timed-lyric > span { color: inherit; background: none; }
}
</style>
