import assert from 'node:assert/strict'
import { test } from 'node:test'
import { macReleasePlan } from '../scripts/package-mac.mjs'

const version = '1.5.5-mac.1'
// The test only builds a configuration. No Apple account or credentials are used.
const credentials = {
  APPLE_TEAM_ID: 'TESTTEAM42', APPLE_API_KEY: 'key.p8', APPLE_API_KEY_ID: 'KEYNAME123',
  APPLE_API_ISSUER: 'issuer', CSC_LINK: 'example.p12', CSC_KEY_PASSWORD: 'test',
}
const tagged = { GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'mac-v' + version }

test('local Mac builds use a temporary signature and keep their prerelease name off numeric bundle fields', () => {
  const { config, name, signed } = macReleasePlan(version, {})
  assert.equal(name, 'CloudMusic-Simple-' + version + '-arm64.dmg')
  assert.equal(signed, false)
  assert.equal(config.mac.identity, '-')
  assert.equal(config.mac.bundleShortVersion, '1.5.5')
  assert.equal(config.mac.bundleVersion, '1.5.5')
  assert.equal(config.extraMetadata.version, version)
  assert.equal(config.mac.notarize, false)
  assert.equal(config.dmg.sign, false)
  assert.equal(config.directories.output, 'release/mac')
})

test('release tags must match the Mac version and cannot fall back to local signing', () => {
  assert.throws(() => macReleasePlan('../latest', {}), /macVersion/)
  assert.throws(() => macReleasePlan(version, { GITHUB_REF_TYPE: 'tag' }), /Tag/)
  assert.throws(() => macReleasePlan(version, { ...tagged, GITHUB_REF_NAME: 'mac-v1.5.5' }), /Tag/)
  assert.throws(() => macReleasePlan(version, tagged), /Developer ID/)
  assert.throws(() => macReleasePlan(version, { MAC_SIGNING: 'custom' }), /Unknown/)
})

test('Developer ID builds sign both the app and image and reject incomplete signing inputs', () => {
  const env = { ...credentials, ...tagged, MAC_SIGNING: 'developer-id' }
  const { config } = macReleasePlan(version, env)
  assert.equal(config.forceCodeSigning, true)
  assert.equal(config.mac.identity, credentials.APPLE_TEAM_ID)
  assert.equal(config.mac.hardenedRuntime, true)
  assert.equal(config.mac.notarize, true)
  assert.equal(config.dmg.sign, true)
  for (const key of Object.keys(credentials)) {
    assert.throws(() => macReleasePlan(version, { ...env, [key]: '  ' }), new RegExp('Missing ' + key))
  }
  assert.throws(() => macReleasePlan(version, { ...env, APPLE_TEAM_ID: '-' }), /Invalid Apple team/)
})
