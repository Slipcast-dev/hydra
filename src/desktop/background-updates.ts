import {createHash, randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import {promisify} from 'node:util'
import {installerName, newerRelease, releaseVersion, trustedReleaseTransport, trustedReleaseUrl, validToolKey, verifyToolManifest} from './update-policy.js'

const run = promisify(execFile)

export type UpdateConfig = {electronFeed?: string; installerFeed?: string; toolFeed?: string; ffmpegFeed?: string; toolKey?: string}

export async function readUpdateConfig(resources: string): Promise<UpdateConfig> {
  try {
    const raw = JSON.parse(await fs.readFile(path.join(resources, 'hydra-updates.json'), 'utf8')) as Record<string, unknown>
    return {
      electronFeed: typeof raw.electronFeed === 'string' && trustedReleaseUrl(raw.electronFeed) ? raw.electronFeed : undefined,
      installerFeed: typeof raw.installerFeed === 'string' && trustedReleaseUrl(raw.installerFeed) ? raw.installerFeed : undefined,
      toolFeed: typeof raw.toolFeed === 'string' && trustedReleaseUrl(raw.toolFeed) ? raw.toolFeed : undefined,
      ffmpegFeed: typeof raw.ffmpegFeed === 'string' && trustedReleaseUrl(raw.ffmpegFeed) ? raw.ffmpegFeed : undefined,
      toolKey: validToolKey(raw.toolKey) ? raw.toolKey : undefined,
    }
  } catch { return {} }
}

export type DesktopTool = 'yt-dlp' | 'ffmpeg'

export async function locateManagedTool(tool: DesktopTool, userData: string, storage = 'verified-tools'): Promise<string | undefined> {
  const bin = path.join(userData, storage, tool)
  try {
    if (!(await fs.lstat(bin)).isFile()) return undefined
    await fs.access(bin, fs.constants.X_OK)
    return bin
  } catch { return undefined }
}

export function desktopToolVersion(tool: DesktopTool, output: string): string | undefined {
  const value = tool === 'yt-dlp' ? output.trim() : /^ffmpeg version (\d{1,4}\.\d{1,4}\.\d{1,4})(?:\s|$)/.exec(output)?.[1]
  return value && releaseVersion(value) ? value : undefined
}

export function desktopToolAsset(tool: DesktopTool, url: string): boolean {
  return trustedReleaseUrl(url) && new URL(url).pathname.split('/')[4] === 'download' &&
    new URL(url).pathname.split('/').at(-1) === (tool === 'ffmpeg' ? 'ffmpeg-macos-x64' : 'yt-dlp')
}

async function getAsset(url: string, signal: AbortSignal): Promise<Response> {
  if (!trustedReleaseUrl(url)) throw new Error('Unexpected GitHub Releases URL')
  let target = url
  for (let i = 0; i < 5; i++) {
    const response = await fetch(target, {redirect: 'manual', signal})
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location')
      await response.body?.cancel()
      if (!location) throw new Error('Missing download location')
      target = new URL(location, target).href
      if (!trustedReleaseTransport(target)) throw new Error('Unexpected redirect target')
      continue
    }
    if (response.status !== 200 || !response.body) throw new Error('GitHub release asset unavailable')
    return response
  }
  throw new Error('Too many GitHub redirects')
}

async function signedAsset(feed: string, key: string, cancelled: AbortSignal) {
  const manifest = await getAsset(feed, AbortSignal.any([cancelled, AbortSignal.timeout(20_000)]))
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = manifest.body!.getReader()
  try {
    for (;;) {
      const {done, value} = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 64 * 1024) throw new Error('Oversized tool manifest')
      chunks.push(value)
    }
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock() }
  return verifyToolManifest(Buffer.concat(chunks), key)
}

export async function updateDesktopTool(tool: DesktopTool, config: UpdateConfig, userData: string,
                                        cancelled: AbortSignal): Promise<boolean> {
  const feed = tool === 'ffmpeg' ? config.ffmpegFeed : config.toolFeed
  if (!feed || !config.toolKey) return false
  const next = await signedAsset(feed, config.toolKey, cancelled)
  if (!desktopToolAsset(tool, next.url)) throw new Error('Unexpected tool asset')
  const options = {timeout: 40_000, signal: cancelled}
  const args = [tool === 'ffmpeg' ? '-version' : '--version']
  const installed = await locateManagedTool(tool, userData)
  if (installed) {
    const current = desktopToolVersion(tool, (await run(installed, args, options)).stdout)
    if (!current || !newerRelease(next.version, current)) return false
  }
  const directory = path.join(userData, 'verified-tools')
  await fs.mkdir(directory, {recursive: true, mode: 0o700})
  if (!(await fs.lstat(directory)).isDirectory()) throw new Error('Unexpected tool directory')
  const staging = path.join(directory, randomUUID() + '.update')
  try {
    const data = await getAsset(next.url, AbortSignal.any([cancelled, AbortSignal.timeout(180_000)]))
    const reader = data.body!.getReader()
    const handle = await fs.open(staging, 'wx', 0o600)
    const hash = createHash('sha256')
    let bytes = 0
    try {
      for (;;) {
        const {done, value} = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > 100 * 1024 * 1024) throw new Error('Oversized tool')
        hash.update(value)
        for (let offset = 0; offset < value.byteLength;) {
          const result = await handle.write(value, offset)
          if (!result.bytesWritten) throw new Error('Unable to write update')
          offset += result.bytesWritten
        }
      }
    } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); await handle.close() }
    if (!bytes || hash.digest('hex') !== next.sha256) throw new Error('Tool hash mismatch')
    await fs.chmod(staging, 0o700)
    const actual = desktopToolVersion(tool, (await run(staging, args, options)).stdout)
    if (actual !== next.version) throw new Error('Tool version mismatch')
    cancelled.throwIfAborted()
    await fs.rename(staging, path.join(directory, tool))
    return true
  } finally { await fs.rm(staging, {force: true}).catch(() => undefined) }
}

export async function prefetchInstaller(config: UpdateConfig, version: string, parent: string,
                                       cancelled: AbortSignal, onDownload: () => void = () => {}): Promise<boolean> {
  if (config.electronFeed || !config.installerFeed || !config.toolKey) return false
  const next = await signedAsset(config.installerFeed, config.toolKey, cancelled)
  if (!newerRelease(next.version, version)) return false
  const leaf = installerName(next, "electron-x64")
  const folder = path.join(parent, "HYDRA Updates")
  await fs.mkdir(folder, {recursive: true, mode: 0o700})
  if (!(await fs.lstat(folder)).isDirectory()) throw new Error("Unexpected update directory")
  const final = path.join(folder, leaf)
  try { await fs.lstat(final); return false } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e }
  onDownload()
  const stage = path.join(folder, "." + randomUUID() + ".part")
  try {
    const response = await getAsset(next.url, AbortSignal.any([cancelled, AbortSignal.timeout(600_000)]))
    const reader = response.body!.getReader()
    const file = await fs.open(stage, "wx", 0o600)
    const hash = createHash("sha256")
    let size = 0
    try {
      for (;;) {
        const {done, value} = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > 512 * 1024 * 1024) throw new Error("Installer too large")
        hash.update(value)
        for (let at = 0; at < value.length;) {
          const written = (await file.write(value, at)).bytesWritten
          if (!written) throw new Error("Failed writing installer")
          at += written
        }
      }
    } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); await file.close() }
    if (!size || hash.digest("hex") !== next.sha256) throw new Error("Installer SHA-256 mismatch")
    cancelled.throwIfAborted()
    if (process.platform === "darwin") {
      const marker = "0083;" + Math.floor(Date.now() / 1000).toString(16) + ";HYDRA;" + randomUUID()
      await run("/usr/bin/xattr", ["-w", "com.apple.quarantine", marker, stage], {timeout: 5_000, signal: cancelled})
    }
    cancelled.throwIfAborted()
    try { await fs.link(stage, final) } catch (e) { if ((e as NodeJS.ErrnoException).code === "EEXIST") return false; throw e }
    return true
  } finally { await fs.rm(stage, {force: true}).catch(() => undefined) }
}
