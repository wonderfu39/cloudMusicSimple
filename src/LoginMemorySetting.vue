<script setup lang="ts">
import { ref, watch } from 'vue'
import type { LoginMemory } from '../shared/music'

const props = defineProps<{ connected: boolean }>()
const state = ref<LoginMemory>()
const busy = ref(false)
const error = ref('')
let request = 0

// The account panel may close or the account may change while macOS presents
// a Keychain prompt. Only the latest request can update the switch.
async function sync(enabled?: boolean) {
  const key = ++request
  busy.value = true
  error.value = ''
  try {
    const value = await window.desktopWindow?.rememberLogin?.(enabled)
    if (key === request) state.value = value
  } catch {
    if (key === request && enabled !== undefined) {
      error.value = enabled ? '未能保存登录，请检查钥匙串权限。' : '未能删除登录记录，请重试。'
    }
  } finally {
    if (key === request) busy.value = false
  }
}

watch(() => props.connected, () => { void sync() }, { immediate: true })
</script>

<template>
  <div v-if="state === 'locked'" class="setting">
    <span>无法读取已保存的登录</span>
    <button class="secondary-button" :disabled="busy" @click="sync(false)">清除记录</button>
  </div>
  <label v-else-if="state && connected" class="setting performance-setting">
    <span><span id="remember-label">记住本次登录</span><small id="remember-description">使用 Mac 钥匙串加密，关闭后删除记录</small></span>
    <input type="checkbox" role="switch" aria-labelledby="remember-label" aria-describedby="remember-description"
      :checked="state === 'saved'" :disabled="busy" @click.prevent="sync(state !== 'saved')" />
  </label>
  <p v-if="error" class="account-error" role="alert">{{ error }}</p>
</template>
