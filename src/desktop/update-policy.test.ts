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


test('desktop tool feeds bind FFmpeg to the Intel artifact and parse versions', async () => {
  const {desktopToolAsset, desktopToolVersion} = await import('./background-updates.js')
  const base = 'https://github.com/Slipcast-dev/hydra/releases/download/v1.2.0/'
  assert.equal(desktopToolAsset('ffmpeg', base + 'ffmpeg-macos-x64'), true)
  assert.equal(desktopToolAsset('ffmpeg', base + 'ffmpeg-macos-arm64'), false)
  assert.equal(desktopToolAsset('ffmpeg', base + 'yt-dlp'), false)
  assert.equal(desktopToolAsset('yt-dlp', base + 'yt-dlp'), true)
  assert.equal(desktopToolVersion('ffmpeg', 'ffmpeg version 8.0.2 Copyright'), '8.0.2')
  assert.equal(desktopToolVersion('ffmpeg', 'something version 8.0.2'), undefined)
  assert.equal(desktopToolVersion('yt-dlp', '2026.11.23\n'), '2026.11.23')
})


test('installs a signed tool once and preserves it on failed update', async context => {
  const fs = await import('node:fs/promises')
  const path = await import('node:path')
  const os = await import('node:os')
  const {createHash} = await import('node:crypto')
  const {updateDesktopTool, locateManagedTool} = await import('./background-updates.js')
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'hydra-tools-test-'))
  context.after(() => fs.rm(tmp, {recursive: true, force: true}))
  const keys = generateKeyPairSync('ed25519')
  const cfg = {
    ffmpegFeed: 'https://github.com/Slipcast-dev/hydra/releases/latest/download/hydra-ffmpeg-x64.json',
    toolKey: keys.publicKey.export({format: 'der', type: 'spki'}).subarray(-32).toString('base64'),
  }
  const url = 'https://github.com/Slipcast-dev/hydra/releases/download/v1.2.0/ffmpeg-macos-x64'
  let version = '8.0.2'
  const bytes = '#!/bin/sh\nprintf "ffmpeg version 8.0.2\\n"\n'
  let sha256 = createHash('sha256').update(bytes).digest('hex')
  context.mock.method(globalThis, 'fetch', async (target: string) => {
    if (target === cfg.ffmpegFeed) {
      const payload = Buffer.from(JSON.stringify({version, url, sha256}))
      return new Response(JSON.stringify({payload: payload.toString('base64'), signature: sign(null, payload, keys.privateKey).toString('base64')}))
    }
    assert.equal(target, url)
    return new Response(bytes)
  })
  const signal = new AbortController().signal
  assert.equal(await locateManagedTool('ffmpeg', tmp), undefined)
  assert.equal(await updateDesktopTool('ffmpeg', cfg, tmp, signal), true)
  assert.equal(await updateDesktopTool('ffmpeg', cfg, tmp, signal), false)
  version = '8.0.3'
  sha256 = 'f'.repeat(64)
  await assert.rejects(updateDesktopTool('ffmpeg', cfg, tmp, signal), /hash mismatch/)
  const installed = await locateManagedTool('ffmpeg', tmp)
  assert.equal(await fs.readFile(installed!, 'utf8'), bytes)
  assert.deepEqual(await fs.readdir(path.dirname(installed!)), ['ffmpeg'])
})
