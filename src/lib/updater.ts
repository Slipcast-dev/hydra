import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {downloadYtDlpBinary, findExistingYtDlp, getYtDlpVersion, resolveFfmpeg} from './ytdlp.js'

const UPDATER_STATE_FILE = path.join(os.homedir(), '.config', 'hydra', 'updater.json')
const YTDLP_LATEST_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest'
const YTDLP_LATEST_API = 'https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest'

export type UpdatePhase = 'checking' | 'downloading' | 'updated' | 'restarting' | 'idle'

export type UpdateStatusEvent = {
  phase: UpdatePhase
  message: string
  version?: string
}

export type LibraryUpdateResult = {
  updated: boolean
  needsRestart: boolean
  fromVersion: string | null
  toVersion: string | null
  binaryPath?: string
  hasFfmpeg: boolean
}

/**
 * Compare dot-separated numeric version strings (e.g. "2026.02.21" vs "2026.03.05" or "2026.03.05.1").
 * Returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareVersions(a: string, b: string): number {
  const parse = (raw: string): number[] =>
    raw
      .trim()
      .replace(/^v/i, '')
      .split(/[^0-9]+/)
      .filter(Boolean)
      .map(n => Number.parseInt(n, 10))

  const pa = parse(a)
  const pb = parse(b)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0
    const vb = pb[i] ?? 0
    if (va < vb) return -1
    if (va > vb) return 1
  }
  return 0
}

/** Extract a release tag from a GitHub release URL such as .../releases/tag/2026.03.17 */
export function parseReleaseTagFromUrl(url: string): string | null {
  const match = /\/releases\/tag\/([^/?#]+)/i.exec(url)
  return match?.[1] ? decodeURIComponent(match[1]).trim() : null
}

/** Parse a SHA2-256SUMS manifest and return the lowercase 64-char hex digest for `assetName`, or null. */
export function parseSha256Sums(content: string, assetName: string): string | null {
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const match = /^([a-fA-F0-9]{64})\s+\*?(\S+)$/.exec(line)
    if (match?.[1] && match[2] === assetName) {
      return match[1].toLowerCase()
    }
  }
  return null
}

function isTrustedGitHubUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl, YTDLP_LATEST_URL)
    return parsed.protocol === 'https:' && (parsed.hostname === 'github.com' || parsed.hostname === 'www.github.com')
  } catch {
    return false
  }
}

export function createTimeoutSignal(ms: number, external?: AbortSignal): AbortSignal {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  if (external) {
    if (external.aborted) {
      clearTimeout(timer)
      controller.abort()
    } else {
      external.addEventListener(
        'abort',
        () => {
          clearTimeout(timer)
          controller.abort()
        },
        {once: true},
      )
    }
  }
  controller.signal.addEventListener('abort', () => clearTimeout(timer), {once: true})
  return controller.signal
}

/**
 * Fetch the latest yt-dlp release tag from GitHub.
 * Tries the lightweight /releases/latest redirect first (no GitHub API rate limit),
 * then falls back to the GitHub Releases JSON API.
 */
export async function fetchLatestYtDlpVersion(signal?: AbortSignal): Promise<string | null> {
  try {
    const res = await fetch(YTDLP_LATEST_URL, {
      method: 'HEAD',
      redirect: 'manual',
      signal: createTimeoutSignal(12_000, signal),
    })
    const location = res.headers.get('location')
    if (location && isTrustedGitHubUrl(location)) {
      const tag = parseReleaseTagFromUrl(location)
      if (tag) return tag
    }
    if (res.url && isTrustedGitHubUrl(res.url)) {
      const tag = parseReleaseTagFromUrl(res.url)
      if (tag) return tag
    }
  } catch {
    // Fall through to GitHub API fallback
  }

  try {
    const res = await fetch(YTDLP_LATEST_API, {
      headers: {Accept: 'application/vnd.github+json', 'User-Agent': 'HYDRA-Updater'},
      signal: createTimeoutSignal(12_000, signal),
    })
    if (!res.ok) return null
    const data = (await res.json()) as {tag_name?: unknown}
    return typeof data?.tag_name === 'string' && data.tag_name.trim() ? data.tag_name.trim() : null
  } catch {
    return null
  }
}

async function saveUpdaterState(state: {
  lastCheckAt: string
  lastUpdatedAt?: string
  ytdlpVersion: string | null
  hasFfmpeg: boolean
}): Promise<void> {
  const tmpPath = `${UPDATER_STATE_FILE}.${process.pid}.${Date.now()}.tmp`
  try {
    await fs.mkdir(path.dirname(UPDATER_STATE_FILE), {recursive: true, mode: 0o700})
    await fs.writeFile(tmpPath, `${JSON.stringify(state, null, 2)}\n`, {mode: 0o600})
    await fs.rename(tmpPath, UPDATER_STATE_FILE)
  } catch {
    await fs.rm(tmpPath, {force: true}).catch(() => {})
    // non-fatal
  }
}

/**
 * Check whether runtime libraries (yt-dlp, ffmpeg) are present and up to date.
 * If yt-dlp is missing or outdated, downloads and atomically installs the latest
 * standalone release in the background and signals whether the app should restart.
 */
export async function checkAndUpdateLibraries(
  onStatus?: (event: UpdateStatusEvent) => void,
  signal?: AbortSignal,
): Promise<LibraryUpdateResult> {
  const [existingPath, ffmpegInfo] = await Promise.all([findExistingYtDlp(), resolveFfmpeg()])
  const hasFfmpeg = ffmpegInfo.available
  const currentVersion = existingPath ? await getYtDlpVersion(existingPath) : null

  const latestVersion = await fetchLatestYtDlpVersion(signal)
  const now = new Date().toISOString()

  if (!latestVersion) {
    await saveUpdaterState({lastCheckAt: now, ytdlpVersion: currentVersion, hasFfmpeg})
    return {
      updated: false,
      needsRestart: false,
      fromVersion: currentVersion,
      toVersion: currentVersion,
      binaryPath: existingPath ?? undefined,
      hasFfmpeg,
    }
  }

  const needsDownload = !currentVersion || compareVersions(currentVersion, latestVersion) < 0
  if (!needsDownload) {
    await saveUpdaterState({lastCheckAt: now, ytdlpVersion: currentVersion, hasFfmpeg})
    return {
      updated: false,
      needsRestart: false,
      fromVersion: currentVersion,
      toVersion: currentVersion,
      binaryPath: existingPath ?? undefined,
      hasFfmpeg,
    }
  }

  onStatus?.({
    phase: 'downloading',
    message: `Обновление библиотек: yt-dlp ${latestVersion}…`,
    version: latestVersion,
  })

  const binaryPath = await downloadYtDlpBinary(signal)
  const installedVersion = (await getYtDlpVersion(binaryPath)) ?? latestVersion

  await saveUpdaterState({
    lastCheckAt: now,
    lastUpdatedAt: now,
    ytdlpVersion: installedVersion,
    hasFfmpeg,
  })

  return {
    updated: true,
    needsRestart: true,
    fromVersion: currentVersion,
    toVersion: installedVersion,
    binaryPath,
    hasFfmpeg,
  }
}
