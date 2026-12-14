import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'

// Keep Windows' version and installer settings independent of Mac prereleases.
export function macReleasePlan(version, env) {
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*)?$/.test(version)) {
    throw new Error('Invalid macVersion')
  }
  const tagged = env.GITHUB_REF_TYPE === 'tag'
  if (tagged && env.GITHUB_REF_NAME !== 'mac-v' + version) throw new Error('Tag must match mac-v' + version)
  const mode = env.MAC_SIGNING || 'adhoc'
  if (mode !== 'adhoc' && mode !== 'developer-id') throw new Error('Unknown Mac signing mode')
  const signed = mode === 'developer-id'
  if (tagged && !signed) throw new Error('Mac release tags require Developer ID signing')
  if (signed) {
    // Reject a partial signing setup before electron-builder can silently skip notarization.
    for (const key of ['APPLE_TEAM_ID', 'APPLE_API_KEY', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER', 'CSC_LINK', 'CSC_KEY_PASSWORD']) {
      if (!env[key]?.trim()) throw new Error('Missing ' + key)
    }
    if (!/^[A-Z0-9]{10}$/.test(env.APPLE_TEAM_ID)) throw new Error('Invalid Apple team')
  }
  const name = 'CloudMusic-Simple-' + version + '-arm64.dmg'
  return { name, signed, config: {
    extends: './electron-builder.yml',
    directories: { output: 'release/mac' },
    extraMetadata: { version },
    forceCodeSigning: signed,
    mac: {
      type: 'distribution',
      // Keep the prerelease suffix in app.getVersion() and the DMG name only.
      bundleShortVersion: version.split('-')[0],
      bundleVersion: version.split('-')[0],
      identity: signed ? env.APPLE_TEAM_ID : '-',
      hardenedRuntime: true,
      notarize: signed,
    },
    dmg: { artifactName: name, sign: signed, writeUpdateInfo: false },
  } }
}

async function packageMac() {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') throw new Error('Use an Apple Silicon Mac')
  const { macVersion } = JSON.parse(readFileSync('package.json', 'utf8'))
  const { name, signed, config } = macReleasePlan(macVersion, process.env)
  const { build, Platform, Arch } = await import('electron-builder')
  await build({ targets: Platform.MAC.createTarget(['dmg'], Arch.arm64), config, publish: 'never' })
  const app = join(config.directories.output, 'mac-arm64', 'CloudMusic Simple.app')
  const image = join(config.directories.output, name)
  const run = (command, ...args) => execFileSync(command, args, { stdio: 'inherit' })
  run('codesign', '--verify', '--deep', '--strict', app)
  if (signed) {
    // Verify the app ticket and sign/notarize the outer DMG before hashing the final bytes.
    run('xcrun', 'stapler', 'validate', app)
    run('codesign', '--verify', '--strict', image)
    run('xcrun', 'notarytool', 'submit', image, '--wait', '--key', process.env.APPLE_API_KEY,
      '--key-id', process.env.APPLE_API_KEY_ID, '--issuer', process.env.APPLE_API_ISSUER)
    run('xcrun', 'stapler', 'staple', image)
    run('xcrun', 'stapler', 'validate', image)
    run('spctl', '--assess', '--type', 'execute', app)
  }
  run('hdiutil', 'verify', image)
  const hash = createHash('sha256').update(readFileSync(image)).digest('hex')
  writeFileSync(image + '.sha256', hash + '  ' + basename(image) + '\n')
  console.log(image, hash, signed ? 'Developer ID, notarized' : 'ad hoc, local testing only')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await packageMac()
