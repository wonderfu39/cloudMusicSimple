import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { CommunityMusic } from '../server/community.ts'
import type { SessionProtector } from '../server/credential-store.ts'
import { MacLoginFile } from '../server/session-file.ts'

const cookie = 'MUSIC_U=synthetic'
const cipher = 'not-a-real-keychain-record'

// Neither the real login endpoints nor the system Keychain are used by these tests.
async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'mac-login-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const path = join(root, 'mac-login.dat')
  const store: SessionProtector = {
    format: 'safeStorage',
    async protect(value) { assert.equal(value, cookie); return cipher },
    async unprotect(value) { assert.equal(value, cipher); return cookie },
  }
  const login = () => new MacLoginFile(store, root)
  function client() {
    const music = new CommunityMusic()
    music.useMacLogin(login())
    const replies: Record<string, unknown> = {
      login_qr_key: { data: { unikey: 'test-key' } },
      login_qr_create: { data: { qrurl: 'https://music.163.com/login?code=example' } },
      login_qr_check: { code: 803, cookie },
      user_account: { code: 200, profile: { userId: 42, nickname: '听众' } },
    }
    Object.assign(music, { async call(name: string) {
      assert.ok(Object.hasOwn(replies, name))
      return { body: replies[name] }
    } })
    return music
  }
  return { root, path, store, login, client }
}

test('Mac login is per-account opt-in, never automatic at startup or QR confirmation', async t => {
  const { client, root, store, path } = await fixture(t)
  const protect = t.mock.method(store, 'protect')
  const unprotect = t.mock.method(store, 'unprotect')
  const first = client()
  assert.equal(await first.rememberLogin(), 'off')
  await assert.rejects(first.rememberLogin(true), /Sign in required/)
  assert.equal((await first.login()).status, 'authorizing')
  assert.equal((await first.session()).status, 'ready')
  assert.deepEqual(await readdir(root), [])
  assert.equal(protect.mock.callCount() + unprotect.mock.callCount(), 0)
  assert.equal(await first.rememberLogin(true), 'saved')
  assert.deepEqual(JSON.parse(await readFile(path, 'ascii')), { copies: [{ format: 'safeStorage', data: cipher }] })
  if (process.platform !== 'win32') assert.equal((await stat(path)).mode & 0o777, 0o600)
  const second = client()
  assert.equal((await second.session()).status, 'ready')
  assert.equal(await second.rememberLogin(), 'saved')
  assert.equal(unprotect.mock.callCount(), 1)
  assert.equal(await second.rememberLogin(false), 'off')
  assert.equal((await second.session()).status, 'ready')
  assert.equal((await client().session()).status, 'signed-out')
  assert.deepEqual(await readdir(root), [])
})

test('Keychain denial keeps playback usable and never creates a plaintext fallback', async t => {
  const { path, root, login, store, client } = await fixture(t)
  const mac = client()
  await mac.login()
  await mac.session()
  const deny = t.mock.method(store, 'protect', async () => { throw new Error('locked') })
  await assert.rejects(mac.rememberLogin(true), /locked/)
  assert.equal(await mac.rememberLogin(), 'off')
  assert.equal((await mac.session()).status, 'ready')
  assert.deepEqual(await readdir(root), [])
  deny.mock.restore()
  await mac.rememberLogin(true)
  const before = await readFile(path)
  t.mock.method(store, 'unprotect', async () => { throw new Error('locked') })
  const locked = client()
  assert.equal((await locked.session()).status, 'signed-out')
  assert.equal(await locked.rememberLogin(), 'locked')
  assert.deepEqual(await readFile(path), before)
  await writeFile(path, 'broken')
  assert.equal(await login().load(), '')
  await locked.rememberLogin(false)
  assert.deepEqual(await readdir(root), [])
})

test('an outstanding Keychain prompt cannot resurrect login after logout', async t => {
  const { store, root, client } = await fixture(t)
  const music = client()
  await music.login()
  await music.session()
  const prompt = Promise.withResolvers<string>()
  const started = Promise.withResolvers<void>()
  t.mock.method(store, 'protect', () => { started.resolve(); return prompt.promise })
  const save = music.rememberLogin(true)
  await started.promise
  const logout = music.logout()
  prompt.resolve(cipher)
  await Promise.all([save, logout])
  assert.equal(await music.rememberLogin(), 'off')
  assert.equal((await music.session()).status, 'signed-out')
  assert.deepEqual(await readdir(root), [])
})
