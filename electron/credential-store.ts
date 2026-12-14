import { safeStorage } from 'electron'
import type { SessionProtector } from '../server/credential-store.ts'

/** Defer Keychain access until a user opts in or an encrypted login exists.
 * A locked Keychain must never prevent the rest of the app from starting. */
export async function safeStorageProtector(): Promise<SessionProtector | undefined> {
  if (process.platform === 'darwin') {
    const requireStore = async () => {
      const store = await availableStore()
      if (!store) throw new Error('Keychain unavailable')
      return store
    }
    return {
      format: 'safeStorage',
      async protect(plain) { return (await requireStore()).protect(plain) },
      async unprotect(cipher) { return (await requireStore()).unprotect(cipher) },
    }
  }
  if (process.platform === 'win32') return availableStore()
}

async function availableStore(): Promise<SessionProtector | undefined> {
  // The asynchronous API replaces the synchronous one in Electron 46.
  if (typeof safeStorage.isAsyncEncryptionAvailable === 'function') {
    if (await safeStorage.isAsyncEncryptionAvailable()) {
      return {
        format: 'safeStorage',
        async protect(plain: string) {
          const buffer = await safeStorage.encryptStringAsync(plain)
          return buffer.toString('base64')
        },
        async unprotect(cipher: string) {
          const result = await safeStorage.decryptStringAsync(Buffer.from(cipher, 'base64'))
          return result.result
        },
      }
    }
  }
  if (typeof safeStorage.isEncryptionAvailable !== 'function' || !safeStorage.isEncryptionAvailable()) return undefined
  return {
    format: 'safeStorage',
    async protect(plain: string) {
      return safeStorage.encryptString(plain).toString('base64')
    },
    async unprotect(cipher: string) {
      return safeStorage.decryptString(Buffer.from(cipher, 'base64'))
    },
  }
}
