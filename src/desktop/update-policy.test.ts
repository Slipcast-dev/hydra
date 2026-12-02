import assert from 'node:assert/strict'
import {generateKeyPairSync, sign} from 'node:crypto'
import test from 'node:test'
import {newerRelease, trustedReleaseTransport, trustedReleaseUrl, verifyToolManifest} from './update-policy.js'

test('GitHub update URLs are restricted to this release repository and HTTPS transport', () => {
  assert.ok(trustedReleaseUrl('https://github.com/Slipcast-dev/hydra/releases/latest/download/release.json'))
  assert.ok(trustedReleaseTransport('https://release-assets.githubusercontent.com/example?signature=x'))
  for (const url of ['http://github.com/Slipcast-dev/hydra/releases/latest/download/a',
    'https://github.com/Other/hydra/releases/latest/download/a', 'https://github.com.attacker.com/a',
    'https://someone@github.com/Slipcast-dev/hydra/releases/latest/download/a']) assert.equal(trustedReleaseTransport(url), false)
})

test('rejects old and malformed versions and verifies publisher signatures', () => {
  assert.ok(newerRelease('2026.12.02', '2026.11.23'))
  assert.equal(newerRelease('2026.12.02-beta', '2026.11.23'), false)
  assert.equal(newerRelease('1.2.3', '1.2.3.0'), false)
  const keys = generateKeyPairSync('ed25519')
  const publicKey = keys.publicKey.export({format: 'der', type: 'spki'}).subarray(-32).toString('base64')
  const manifest = (url: string, tamper = false) => {
    const payload = Buffer.from(JSON.stringify({version: '2026.12.02', url, sha256: 'a'.repeat(64)}))
    return Buffer.from(JSON.stringify({
      payload: (tamper ? Buffer.concat([payload, Buffer.from(' ')]) : payload).toString('base64'),
      signature: sign(null, payload, keys.privateKey).toString('base64'),
    }))
  }
  const valid = 'https://github.com/Slipcast-dev/hydra/releases/download/v1.2.0/yt-dlp'
  assert.equal(verifyToolManifest(manifest(valid), publicKey).version, '2026.12.02')
  assert.throws(() => verifyToolManifest(manifest(valid, true), publicKey))
  assert.throws(() => verifyToolManifest(manifest('https://example.com/yt-dlp'), publicKey))
})

test('only publishes a newer verified Intel DMG and never overwrites it', async context => {
  const fs = await import('node:fs/promises')
  const path = await import('node:path')
  const os = await import('node:os')
  const {createHash} = await import('node:crypto')
  const {prefetchInstaller} = await import('./background-updates.js')
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'hydra-installer-test-'))
  context.after(() => fs.rm(tmp, {recursive: true, force: true}))
  const keys = generateKeyPairSync('ed25519')
  const key = keys.publicKey.export({format:'der', type:'spki'}).subarray(-32).toString('base64')
  const feed = 'https://github.com/Slipcast-dev/hydra/releases/latest/download/test.json'
  const prefix = 'https://github.com/Slipcast-dev/hydra/releases/download/v1.2.0/'
  const bytes = 'test-only image bytes'
  let version = '1.2.0'
  let sha256 = createHash('sha256').update(bytes).digest('hex')
  context.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === feed) {
      const payload = Buffer.from(JSON.stringify({version, url: prefix + 'HYDRA-' + version + '-electron-x64.dmg', sha256}))
      return new Response(JSON.stringify({payload:payload.toString('base64'), signature:sign(null,payload,keys.privateKey).toString('base64')}))
    }
    return new Response(bytes)
  })
  const cfg = {installerFeed:feed, toolKey:key}
  const signal = new AbortController().signal
  assert.equal(await prefetchInstaller(cfg,'1.2.0',tmp,signal),false)
  assert.equal(await prefetchInstaller(cfg,'1.1.0',tmp,signal),true)
  const folder = path.join(tmp,'HYDRA Updates')
  const filename = path.join(folder,'HYDRA-1.2.0-electron-x64.dmg')
  assert.equal(await fs.readFile(filename,'utf8'),bytes)
  assert.equal(await prefetchInstaller(cfg,'1.1.0',tmp,signal),false)
  version = '1.3.0'
  sha256 = 'f'.repeat(64)
  await assert.rejects(prefetchInstaller(cfg,'1.1.0',tmp,signal),/SHA-256/)
  assert.deepEqual(await fs.readdir(folder),['HYDRA-1.2.0-electron-x64.dmg'])
})
