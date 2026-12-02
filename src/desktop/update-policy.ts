import {createPublicKey, verify} from 'node:crypto'

const ownerPath = /^\/slipcast-dev\/hydra\/releases\/(?:latest\/download|download\/[A-Za-z0-9._-]+)\/[A-Za-z0-9._-]+$/i
const transport = new Set(['release-assets.githubusercontent.com', 'objects.githubusercontent.com'])
const spkiPrefix = Buffer.from('302a300506032b6570032100', 'hex')

export function trustedReleaseUrl(raw: string): boolean {
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && u.host === 'github.com' && !u.username && !u.password &&
      !u.search && !u.hash && ownerPath.test(u.pathname)
  } catch { return false }
}

export function trustedReleaseTransport(raw: string): boolean {
  if (trustedReleaseUrl(raw)) return true
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && !u.username && !u.password && !u.hash && transport.has(u.host)
  } catch { return false }
}

export function releaseVersion(raw: string): number[] | null {
  const value = raw.trim()
  if (!/^\d{1,4}(\.\d{1,4}){2,3}$/.test(value)) return null
  return value.split('.').map(Number)
}

export function newerRelease(candidate: string, current: string): boolean {
  const lhs = releaseVersion(candidate), rhs = releaseVersion(current)
  if (!lhs || !rhs) return false
  for (let i = 0; i < Math.max(lhs.length, rhs.length); i++) {
    const d = (lhs[i] ?? 0) - (rhs[i] ?? 0)
    if (d) return d > 0
  }
  return false
}

function b64(raw: unknown, length?: number): Buffer {
  if (typeof raw !== 'string') throw new Error('Invalid Base64 field')
  const data = Buffer.from(raw, 'base64')
  if (data.toString('base64') !== raw || (length !== undefined && data.length !== length)) {
    throw new Error('Invalid Base64 field or length')
  }
  return data
}

export function validToolKey(raw: unknown): raw is string {
  try { b64(raw, 32); return true } catch { return false }
}

export type ToolManifest = {version: string; url: string; sha256: string}

export function verifyToolManifest(data: Uint8Array, publicKey: string): ToolManifest {
  if (data.byteLength > 64 * 1024) throw new Error('Oversized manifest')
  const envelope = JSON.parse(Buffer.from(data).toString('utf8')) as Record<string, unknown>
  const payload = b64(envelope.payload)
  const signature = b64(envelope.signature, 64)
  const key = createPublicKey({key: Buffer.concat([spkiPrefix, b64(publicKey, 32)]), format: 'der', type: 'spki'})
  if (!verify(null, payload, key, signature)) throw new Error('Invalid tool manifest signature')
  const m = JSON.parse(payload.toString('utf8')) as Record<string, unknown>
  if (typeof m.version !== 'string' || !releaseVersion(m.version) ||
      typeof m.url !== 'string' || !trustedReleaseUrl(m.url) ||
      typeof m.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(m.sha256)) throw new Error('Invalid manifest contents')
  return {version: m.version, url: m.url, sha256: m.sha256}
}

export function installerName(manifest: ToolManifest, variant: "electron-x64" | "swift-arm64"): string {
  if (!releaseVersion(manifest.version) || !trustedReleaseUrl(manifest.url)) throw new Error("Invalid installer manifest")
  const expected = "HYDRA-" + manifest.version + "-" + variant + ".dmg"
  const parts = new URL(manifest.url).pathname.split("/")
  if (parts[3] !== "releases" || parts[4] !== "download" || parts.at(-1) !== expected) throw new Error("Unexpected installer asset")
  return expected
}
