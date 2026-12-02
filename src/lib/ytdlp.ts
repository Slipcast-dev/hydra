import {spawn, type ChildProcess} from 'node:child_process'
import {createHash, timingSafeEqual} from 'node:crypto'
import {constants, createReadStream, createWriteStream, rmSync} from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {formatBytes} from './format.js'
import {createTimeoutSignal, parseSha256Sums} from './updater.js'

const HYDRA_DIR = path.join(os.homedir(), '.hydra', 'bin')
const RELEASE_BASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download'
const MAX_PROBE_STDOUT_BYTES = 64 * 1024 * 1024
const MAX_STDERR_CHARS = 32_768
const STALE_TEMP_AGE_MS = 60 * 60 * 1000

export const MANAGED_YTDLP_PATH = path.join(HYDRA_DIR, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp')

const activeChildren = new Set<ChildProcess>()
const activeProbeDirs = new Set<string>()

process.on('exit', () => {
  for (const child of activeChildren) {
    try {
      child.kill('SIGTERM')
    } catch {
      // ignore already exited child
    }
  }
  for (const dir of activeProbeDirs) {
    try {
      rmSync(dir, {recursive: true, force: true})
    } catch {
      // best-effort cleanup on exit
    }
  }
})

function ytDlpAssetName(): string {
  if (process.platform === 'win32') return 'yt-dlp.exe'
  if (process.platform === 'darwin') return 'yt-dlp_macos'
  return process.arch === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux'
}

// async on purpose: a spawnSync here blocks the event loop, which freezes
// ink mid-frame — the user hits enter and sees nothing until it returns
function commandWorks(cmd: string, args: string[]): Promise<boolean> {
  return new Promise(resolve => {
    let child
    try {
      child = spawn(cmd, args, {stdio: 'ignore', timeout: 10_000})
    } catch {
      resolve(false)
      return
    }
    child.on('error', () => resolve(false))
    child.on('close', code => resolve(code === 0))
  })
}

export function getYtDlpVersion(binaryPath: string): Promise<string | null> {
  return new Promise(resolve => {
    let child
    try {
      child = spawn(binaryPath, ['--version'], {stdio: ['ignore', 'pipe', 'ignore'], timeout: 10_000})
    } catch {
      resolve(null)
      return
    }
    let out = ''
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => {
      out += chunk
    })
    child.on('error', () => resolve(null))
    child.on('close', code => {
      const version = out.trim().split(/\s+/)[0] ?? ''
      resolve(code === 0 && version ? version : null)
    })
  })
}

export async function findExistingYtDlp(): Promise<string | null> {
  // Prefer HYDRA's own managed binary first so background auto-updates always take effect
  if (await commandWorks(MANAGED_YTDLP_PATH, ['--version'])) return MANAGED_YTDLP_PATH
  for (const candidate of ['yt-dlp', '/opt/homebrew/bin/yt-dlp', '/usr/local/bin/yt-dlp']) {
    if (await commandWorks(candidate, ['--version'])) return candidate
  }
  return null
}

async function computeFileSha256(filePath: string): Promise<string> {
  const hash = createHash('sha256')
  await pipeline(createReadStream(filePath), hash)
  return hash.digest('hex')
}

export async function downloadYtDlpBinary(signal?: AbortSignal): Promise<string> {
  await fs.mkdir(HYDRA_DIR, {recursive: true, mode: 0o700})

  const assetName = ytDlpAssetName()
  const sumsUrl = `${RELEASE_BASE}/SHA2-256SUMS`
  const sumsResponse = await fetch(sumsUrl, {signal: createTimeoutSignal(15_000, signal)})
  if (!sumsResponse.ok || !sumsResponse.url.startsWith('https://')) {
    throw new Error(`Не удалось получить контрольные суммы yt-dlp (${sumsResponse.status}).`)
  }
  const expectedSha256 = parseSha256Sums(await sumsResponse.text(), assetName)
  if (!expectedSha256) {
    throw new Error(`Контрольная сумма для ${assetName} не найдена в SHA2-256SUMS.`)
  }

  const url = `${RELEASE_BASE}/${assetName}`
  const response = await fetch(url, {signal: createTimeoutSignal(120_000, signal)})
  if (!response.ok || !response.body || !response.url.startsWith('https://')) {
    throw new Error(`Не удалось скачать yt-dlp (${response.status}). Проверьте подключение и попробуйте снова.`)
  }

  const tmp = `${MANAGED_YTDLP_PATH}.${process.pid}.${Date.now()}.download`
  try {
    await pipeline(Readable.fromWeb(response.body as never), createWriteStream(tmp, {mode: 0o600}), {signal})

    const actualSha256 = await computeFileSha256(tmp)
    const expectedBuf = Buffer.from(expectedSha256, 'hex')
    const actualBuf = Buffer.from(actualSha256, 'hex')
    if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
      throw new Error('Контрольная сумма загруженного yt-dlp не совпала (SHA-256).')
    }

    await fs.chmod(tmp, 0o755)
    const verifiedVersion = await getYtDlpVersion(tmp)
    if (!verifiedVersion) {
      throw new Error('Загруженный файл yt-dlp не прошёл проверку запуска.')
    }
    await fs.rename(tmp, MANAGED_YTDLP_PATH)
    return MANAGED_YTDLP_PATH
  } catch (error) {
    await fs.rm(tmp, {force: true}).catch(() => {})
    throw error
  }
}

/**
 * Resolve a usable yt-dlp binary: HYDRA's managed copy first, then system install
 * (including common macOS Homebrew paths when launched from Finder), then download
 * the standalone binary from GitHub releases.
 */
export async function ensureYtDlp(onStatus: (message: string) => void, signal?: AbortSignal): Promise<string> {
  const existing = await findExistingYtDlp()
  if (existing) return existing

  onStatus('первый запуск: загрузка yt-dlp…')
  return downloadYtDlpBinary(signal)
}

export type FfmpegResolution = {
  available: boolean
  location?: string
}

let cachedFfmpeg: FfmpegResolution | null = null

/**
 * Resolve ffmpeg availability and optional explicit path (memoized once found).
 * System install on PATH returns `{available: true, location: undefined}` so yt-dlp
 * uses it directly; Homebrew or unpacked `ffmpeg-static` returns an explicit path.
 */
export async function resolveFfmpeg(): Promise<FfmpegResolution> {
  if (cachedFfmpeg?.available) return cachedFfmpeg

  if (await commandWorks('ffmpeg', ['-version'])) {
    cachedFfmpeg = {available: true}
    return cachedFfmpeg
  }
  for (const candidate of ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg']) {
    if (await commandWorks(candidate, ['-version'])) {
      cachedFfmpeg = {available: true, location: candidate}
      return cachedFfmpeg
    }
  }
  try {
    const mod = await import('ffmpeg-static')
    const rawPath = (mod.default ?? mod) as unknown as string | null
    const ffmpegPath = rawPath?.replace('app.asar', 'app.asar.unpacked') ?? null
    if (ffmpegPath && (await commandWorks(ffmpegPath, ['-version']))) {
      cachedFfmpeg = {available: true, location: ffmpegPath}
      return cachedFfmpeg
    }
  } catch {
    // ffmpeg-static not installed or unsupported platform
  }
  return {available: false}
}

/**
 * Find explicit ffmpeg path for stream merging / mp3 extraction.
 * Returns undefined if ffmpeg is already on PATH or unavailable.
 */
export async function findFfmpeg(): Promise<string | undefined> {
  return (await resolveFfmpeg()).location
}

export async function cleanupProbeInfo(infoJsonPath?: string): Promise<void> {
  if (!infoJsonPath) return
  const dir = path.dirname(infoJsonPath)
  if (!path.basename(dir).startsWith('hydra-probe-')) return
  activeProbeDirs.delete(dir)
  await fs.rm(dir, {recursive: true, force: true}).catch(() => {})
}

/** Best-effort cleanup of stale HYDRA temp directories/files older than 1 hour. */
export async function cleanupStaleTempFiles(): Promise<void> {
  const cutoff = Date.now() - STALE_TEMP_AGE_MS

  try {
    const tmpRoot = os.tmpdir()
    const entries = await fs.readdir(tmpRoot)
    await Promise.allSettled(
      entries
        .filter(name => name.startsWith('hydra-probe-') || name.startsWith('hydra-info-'))
        .map(async name => {
          const fullPath = path.join(tmpRoot, name)
          if (activeProbeDirs.has(fullPath)) return
          const stat = await fs.stat(fullPath).catch(() => null)
          if (stat && stat.mtimeMs < cutoff) {
            await fs.rm(fullPath, {recursive: true, force: true})
          }
        }),
    )
  } catch {
    // non-fatal
  }

  try {
    const binEntries = await fs.readdir(HYDRA_DIR)
    await Promise.allSettled(
      binEntries
        .filter(name => name.endsWith('.download'))
        .map(async name => {
          const fullPath = path.join(HYDRA_DIR, name)
          const stat = await fs.stat(fullPath).catch(() => null)
          if (stat && stat.mtimeMs < cutoff) {
            await fs.rm(fullPath, {force: true})
          }
        }),
    )
  } catch {
    // HYDRA_DIR may not exist yet
  }
}

export type VideoInfo = {
  title: string
  uploader?: string
  duration?: number
  thumbnail?: string
  webpage_url?: string
  extractor_key?: string
  formats?: RawFormat[]
}

type RawFormat = {
  format_id: string
  ext?: string
  vcodec?: string
  acodec?: string
  height?: number
  width?: number
  abr?: number
  tbr?: number
  filesize?: number
  filesize_approx?: number
}

export type ProbeResult = {
  info: VideoInfo
  /** Raw -J output saved to a private temp file so downloads can skip re-extraction via --load-info-json. */
  infoJsonPath: string
}

export async function probe(ytdlp: string, url: string, signal?: AbortSignal): Promise<ProbeResult> {
  const stdout = await new Promise<string>((resolve, reject) => {
    const child = spawn(ytdlp, ['-J', '--no-playlist', '--no-warnings', '--no-exec', '--', url], {signal})
    activeChildren.add(child)

    let out = ''
    let outBytes = 0
    let stderr = ''
    let overflowed = false

    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')

    child.stdout.on('data', (chunk: string) => {
      outBytes += Buffer.byteLength(chunk, 'utf8')
      if (outBytes > MAX_PROBE_STDOUT_BYTES) {
        overflowed = true
        child.kill('SIGTERM')
        return
      }
      out += chunk
    })
    child.stderr.on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-MAX_STDERR_CHARS)
    })
    child.on('error', err => {
      activeChildren.delete(child)
      reject(err)
    })
    child.on('close', code => {
      activeChildren.delete(child)
      if (overflowed) {
        reject(new Error('Ответ yt-dlp превышает допустимый размер.'))
      } else if (code !== 0) {
        reject(new Error(cleanYtDlpError(stderr) || `yt-dlp exited with code ${code}`))
      } else {
        resolve(out)
      }
    })
  })

  let info: VideoInfo
  try {
    info = JSON.parse(stdout) as VideoInfo
  } catch {
    throw new Error('Не удалось разобрать данные видео от yt-dlp.')
  }

  const probeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hydra-probe-'))
  activeProbeDirs.add(probeDir)
  const infoJsonPath = path.join(probeDir, 'info.json')
  await fs.writeFile(infoJsonPath, stdout, {mode: 0o600})
  return {info, infoJsonPath}
}

export type DownloadChoice = {
  label: string
  kind: 'video' | 'audio'
  args: string[]
}

const MAX_VIDEO_CHOICES = 8

export function buildChoices(info: VideoInfo): DownloadChoice[] {
  const formats = info.formats ?? []
  const choices: DownloadChoice[] = []

  const audioOnly = formats.filter(f => f.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none'))
  const bestAudio = [...audioOnly].sort((a, b) => (b.abr ?? b.tbr ?? 0) - (a.abr ?? a.tbr ?? 0))[0]
  const audioSize = bestAudio?.filesize ?? bestAudio?.filesize_approx

  const videos = formats.filter(f => f.vcodec && f.vcodec !== 'none' && f.height)
  const heights = [...new Set(videos.map(f => f.height as number))].sort((a, b) => b - a)

  for (const height of heights.slice(0, MAX_VIDEO_CHOICES)) {
    const candidates = videos.filter(f => f.height === height)
    const best = [...candidates].sort((a, b) => scoreVideo(b) - scoreVideo(a))[0]!
    const muxed = best.acodec && best.acodec !== 'none'
    const size = (best.filesize ?? best.filesize_approx ?? 0) + (muxed ? 0 : audioSize ?? 0)
    const sizeLabel = size > 0 ? ` · ~${formatBytes(size)}` : ''
    choices.push({
      kind: 'video',
      label: `${height}p · mp4${sizeLabel}`,
      args: [
        '-f',
        `bv*[height=${height}]+ba/b[height=${height}]/bv*[height<=${height}]+ba/b`,
        '--merge-output-format',
        'mp4',
      ],
    })
  }

  if (choices.length === 0) {
    choices.push({
      kind: 'video',
      label: 'лучшее качество · mp4',
      args: ['-f', 'bv*+ba/b', '--merge-output-format', 'mp4'],
    })
  }

  const audioSizeLabel = audioSize ? ` · ~${formatBytes(audioSize)}` : ''
  choices.push({
    kind: 'audio',
    label: `только аудио · mp3${audioSizeLabel}`,
    args: ['-f', 'ba/b', '-x', '--audio-format', 'mp3', '--audio-quality', '0'],
  })

  return choices
}

function scoreVideo(f: RawFormat): number {
  let score = f.tbr ?? 0
  if (f.ext === 'mp4') score += 10_000
  if (f.vcodec?.startsWith('avc')) score += 5_000
  return score
}

export type DownloadProgress = {
  downloadedBytes: number
  totalBytes?: number
  speed?: number
  eta?: number
  part: number
  /** How many files this download resolves to (video+audio merges are 2). */
  totalParts: number
}

export type DownloadHandlers = {
  onProgress: (progress: DownloadProgress) => void
  onProcessing: () => void
}

const PROGRESS_PREFIX = 'HYDRA|'
const FILE_PREFIX = 'HYDRA-FILE|'
const PROGRESS_TEMPLATE = `${PROGRESS_PREFIX}%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s`

export async function download(
  opts: {
    ytdlp: string
    ffmpegLocation?: string
    url: string
    /** When set, reuse the probe's metadata instead of re-extracting — starts much faster. */
    infoJsonPath?: string
    choice: DownloadChoice
    outDir: string
    reportStderrProgress?: boolean
  },
  handlers: DownloadHandlers,
  signal?: AbortSignal,
): Promise<string> {
  await fs.mkdir(opts.outDir, {recursive: true})

  const outDir = await fs.realpath(opts.outDir)
  const stage = await fs.mkdtemp(path.join(outDir, '.hydra-download-'))
  try {
    signal?.throwIfAborted()
    const filepath = await downloadIntoStage(opts, stage, handlers, signal)
    signal?.throwIfAborted()
    return await publishDownload(filepath, stage, outDir)
  } finally {
    await fs.rm(stage, {recursive: true, force: true}).catch(() => {})
  }
}

async function downloadIntoStage(
  opts: Parameters<typeof download>[0],
  stage: string,
  handlers: DownloadHandlers,
  signal?: AbortSignal,
): Promise<string> {
  const args = [
    ...opts.choice.args,
    '--ignore-config',
    '--no-playlist',
    '--no-warnings',
    '--no-exec',
    '--newline',
    // --print implies --quiet, which suppresses progress bars and the
    // [Merger]/[ExtractAudio] lines we detect the processing phase from
    '--no-quiet',
    '--progress',
    '--progress-template',
    `download:${PROGRESS_TEMPLATE}`,
    '--print',
    'after_move:' + FILE_PREFIX + '%(filepath)j',
    '--no-simulate',
    '-o',
    path.join(stage, '%(title).60s.%(ext)s'),
    ...(opts.ffmpegLocation ? ['--ffmpeg-location', opts.ffmpegLocation] : []),
    ...(opts.infoJsonPath ? ['--load-info-json', opts.infoJsonPath] : ['--', opts.url]),
  ]

  return new Promise((resolve, reject) => {
    const child = spawn(opts.ytdlp, args, {signal})
    activeChildren.add(child)

    let stderr = ''
    let filepath = ''
    let part = 0
    let totalParts = 1
    let lastDownloaded = 0
    let buffer = ''
    let stderrBuffer = ''
    let discardStderrLine = false
    let childError: Error | undefined

    const processLine = (rawLine: string, isStderr = false) => {
      const line = rawLine.trim()
      if (!line) return
      if (line.startsWith(PROGRESS_PREFIX)) {
        const [downloaded, total, totalEstimate, speed, eta] = line.slice(PROGRESS_PREFIX.length).split('|')
        const downloadedBytes = toNumber(downloaded) ?? 0
        if (downloadedBytes < lastDownloaded) part++
        lastDownloaded = downloadedBytes
        handlers.onProgress({
          downloadedBytes,
          totalBytes: toNumber(total) ?? toNumber(totalEstimate),
          speed: toNumber(speed),
          eta: toNumber(eta),
          part,
          totalParts,
        })
      } else if (line.includes('Downloading 1 format(s):')) {
        // "[info] xxx: Downloading 1 format(s): 395+251" — each id is one file
        totalParts = (line.split('format(s):')[1] ?? '').trim().split('+').length
      } else if (line.includes('[Merger]') || line.includes('[ExtractAudio]')) {
        handlers.onProcessing()
      } else if (!isStderr && line.startsWith(FILE_PREFIX)) {
        try {
          const result: unknown = JSON.parse(line.slice(FILE_PREFIX.length))
          if (typeof result === 'string') filepath = result
        } catch {
          // Ignore malformed output records.
        }
      }
    }

    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')

    child.stdout.on('data', (chunk: string) => {
      buffer += chunk
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const rawLine of lines) {
        processLine(rawLine)
      }
    })
    child.stderr.on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-MAX_STDERR_CHARS)
      if (!opts.reportStderrProgress) return
      const lines = (stderrBuffer + chunk).split('\n')
      stderrBuffer = lines.pop() ?? ''
      for (const line of lines) {
        if (!discardStderrLine && line.length <= MAX_STDERR_CHARS) processLine(line, true)
        discardStderrLine = false
      }
      if (stderrBuffer.length > MAX_STDERR_CHARS) {
        stderrBuffer = ''
        discardStderrLine = true
      }
    })
    child.on('error', err => {
      childError = err
    })
    child.on('close', code => {
      activeChildren.delete(child)
      if (buffer) {
        processLine(buffer)
        buffer = ''
      }
      if (opts.reportStderrProgress && !discardStderrLine && stderrBuffer) processLine(stderrBuffer, true)
      if (signal?.aborted) {
        reject(new Error('Загрузка отменена.'))
        return
      }
      if (childError) {
        reject(childError)
      } else if (code === 0 && filepath) {
        resolve(filepath)
      } else {
        reject(new Error(cleanYtDlpError(stderr) || `Ошибка загрузки (код yt-dlp: ${code}).`))
      }
    })
  })
}

async function publishDownload(file: string, stage: string, outDir: string): Promise<string> {
  const result = path.resolve(file)
  if (path.dirname(result) !== stage || path.dirname(await fs.realpath(result)) !== stage ||
      !(await fs.lstat(result)).isFile()) {
    throw new Error('Некорректный путь результата загрузки.')
  }
  const {name, ext} = path.parse(result)
  for (let index = 0; index < 1000; index++) {
    const target = path.join(outDir, name + (index ? ' (' + index + ')' : '') + ext)
    try {
      // Atomic publication when the destination filesystem supports hard links.
      await fs.link(result, target)
      return target
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'EEXIST') continue
      if (!['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'EXDEV'].includes(code ?? '')) throw error
    }
    try {
      await fs.copyFile(result, target, constants.COPYFILE_EXCL)
      return target
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }
  throw new Error('Не удалось подобрать свободное имя файла.')
}

function toNumber(value: string | undefined): number | undefined {
  if (!value || value === 'NA' || value === 'None') return undefined
  const n = Number.parseFloat(value)
  return Number.isFinite(n) ? n : undefined
}

function cleanYtDlpError(stderr: string): string {
  const lines = stderr
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.startsWith('ERROR:'))
  const last = lines.at(-1)
  return last ? last.replace(/^ERROR:\s*(\[[^\]]+\]\s*)?/, '') : ''
}
