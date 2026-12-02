import {createRequire} from 'node:module'
import {execFile} from 'node:child_process'
import {createInterface} from 'node:readline'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {app, autoUpdater, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, session, shell} from 'electron'
import {formatBytes, formatDuration, formatEta, formatSpeed, shortenPath} from '../lib/format.js'
import {addToHistory, loadHistory} from '../lib/history.js'
import {detectPlatform, isHttpsUrl, isProbablyUrl} from '../lib/platforms.js'
import {loadSettings, saveSettings} from '../lib/settings.js'
import {prefetchInstaller, readUpdateConfig, locateManagedTool, type DesktopTool, type UpdateConfig} from './background-updates.js'
import {
  buildChoices,
  cleanupProbeInfo,
  cleanupStaleTempFiles,
  download,
  ensureYtDlp,
  findFfmpeg,
  probe,
  type DownloadChoice,
  type DownloadProgress,
} from '../lib/ytdlp.js'
import {isThemeMode, type ThemeMode} from '../theme.js'
import {
  IPC_CHANNELS,
  type DownloadProgressEvent,
  type DownloadResult,
  type HydraHistoryEntry,
  type HydraInitData,
  type ProbeResponse,
} from './types.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const RENDERER_INDEX_PATH = path.join(__dirname, 'renderer', 'index.html')
const RENDERER_INDEX_HREF = pathToFileURL(RENDERER_INDEX_PATH).href
const VERSION: string = createRequire(import.meta.url)('../../package.json').version
const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
}

let mainWindow: BrowserWindow | null = null
let activeController: AbortController | null = null
let updateController: AbortController | null = null
const toolController = new AbortController()
const toolChecks = new Map<DesktopTool, Promise<boolean>>()
type UpdatePhase = 'checking' | 'downloading'
type UpdateSource = DesktopTool | 'HYDRA'
const activeUpdates = new Map<UpdateSource, {phase: UpdatePhase; message: string}>()
const failedTools = new Set<DesktopTool>()
let installerReady = false
let updateConfig: UpdateConfig = {}
let operationsInFlight = 0
let appUpdateReady = false
let appUpdateInstalling = false
let quitting = false
let lastFilepath: string | null = null
let updateInFlight = false
let startupUpdateTimer: NodeJS.Timeout | null = null
let periodicUpdateTimer: NodeJS.Timeout | null = null
let restartTimer: NodeJS.Timeout | null = null
let lastProbe: {
  url: string
  infoJsonPath: string
  choices: DownloadChoice[]
} | null = null

const STARTUP_UPDATE_DELAY_MS = 3_000
const PERIODIC_UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000
const AUTO_RESTART_DELAY_MS = 1_800

function clearUpdateTimers() {
  if (startupUpdateTimer) {
    clearTimeout(startupUpdateTimer)
    startupUpdateTimer = null
  }
  if (periodicUpdateTimer) {
    clearInterval(periodicUpdateTimer)
    periodicUpdateTimer = null
  }
  if (restartTimer) {
    clearTimeout(restartTimer)
    restartTimer = null
  }
}

function flushPendingRestartIfIdle() {
  if (!appUpdateReady || appUpdateInstalling || quitting || operationsInFlight || updateInFlight || toolChecks.size || restartTimer) return
  restartTimer = setTimeout(() => {
    restartTimer = null
    if (quitting || operationsInFlight || updateInFlight || toolChecks.size || appUpdateInstalling || !appUpdateReady) return
    appUpdateInstalling = true
    try { autoUpdater.quitAndInstall() }
    catch { appUpdateInstalling = false; appUpdateReady = false }
  }, AUTO_RESTART_DELAY_MS)
}

function prepareAppUpdates() {
  if (!app.isPackaged || process.platform !== 'darwin' || process.arch !== 'x64' || !updateConfig.electronFeed) return
  autoUpdater.on('error', () => { appUpdateReady = false; appUpdateInstalling = false })
  autoUpdater.on('update-downloaded', () => { appUpdateReady = true; flushPendingRestartIfIdle() })
  try {
    autoUpdater.setFeedURL({url: updateConfig.electronFeed, serverType: 'json'})
    autoUpdater.checkForUpdates()
  } catch { /* Offline or unsupported builds remain usable. */ }
}

async function runBackgroundUpdateCheck() {
  if (!app.isPackaged || process.platform !== 'darwin' || updateInFlight || appUpdateInstalling || quitting) return
  updateInFlight = true
  const controller = new AbortController()
  updateController = controller
  try {
    await Promise.all([checkAppInstaller(controller.signal), checkDesktopTools()])
  }
  finally {
    if (updateController === controller) updateController = null
    updateInFlight = false
    flushPendingRestartIfIdle()
  }
}

async function checkAppInstaller(signal: AbortSignal) {
  setUpdate('HYDRA', 'checking', 'Проверяем обновление HYDRA…')
  try {
    installerReady = await prefetchInstaller(updateConfig, VERSION, app.getPath('downloads'), signal,
      () => setUpdate('HYDRA', 'downloading', 'Скачиваем обновление HYDRA…')) || installerReady
  } catch { /* A missing or unavailable app feed must not block upstream tools. */ }
  finally { setUpdate('HYDRA') }
}

function setUpdate(source: UpdateSource, phase?: UpdatePhase, message?: string) {
  if (phase && message) activeUpdates.set(source, {phase, message})
  else activeUpdates.delete(source)
  if (quitting) return
  const priority = [...activeUpdates.values()].filter(item => item.phase === 'downloading')
  const checking = [...activeUpdates.values()].filter(item => item.phase === 'checking')
  const activity = priority.length ? priority : checking
  if (activity.length) sendToRenderer(IPC_CHANNELS.UPDATE_STATUS, {
    phase: activity[0]!.phase, message: activity.map(item => item.message).join(' · '),
  })
  else if (failedTools.size) sendToRenderer(IPC_CHANNELS.UPDATE_STATUS, {
    phase: 'error', message: 'Не удалось проверить ' + [...failedTools].map(labelForTool).join(' и ') + '.',
  })
  else if (installerReady) sendToRenderer(IPC_CHANNELS.UPDATE_STATUS, {
    phase: 'updated', message: 'Обновление HYDRA в «Загрузки → HYDRA Updates».',
  })
  else sendToRenderer(IPC_CHANNELS.UPDATE_STATUS, {phase: 'idle', message: ''})
}

const labelForTool = (tool: DesktopTool) => tool === 'ffmpeg' ? 'FFmpeg' : tool

function runUpstreamTool(tool: DesktopTool) {
  return new Promise<boolean>(resolve => {
    const script = path.join(process.resourcesPath, 'Tools', 'fetch-macos-tool.sh')
    const folder = path.join(app.getPath('userData'), 'upstream-tools')
    const child = execFile('/bin/bash', [script, tool, 'x64', folder], {
      signal: toolController.signal, timeout: 310_000, maxBuffer: 16 * 1024,
      env: {HOME: app.getPath('home'), PATH: '/usr/bin:/bin', LC_ALL: 'C'},
    }, (err) => resolve(!err))
    if (!child.stdout) return
    const lines = createInterface({input: child.stdout})
    const label = labelForTool(tool)
    lines.on('line', line => {
      if (quitting) return
      if (line === 'checking') setUpdate(tool, 'checking', 'Проверяем ' + label + '…')
      if (line === 'downloading') setUpdate(tool, 'downloading', 'Скачиваем ' + label + '…')
      if (line === 'updating') setUpdate(tool, 'downloading', 'Обновляем ' + label + '…')
    })
  })
}

function checkDesktopTool(tool: DesktopTool): Promise<boolean> {
  const pending = toolChecks.get(tool)
  if (pending) return pending
  failedTools.delete(tool)
  setUpdate(tool, 'checking', 'Проверяем ' + labelForTool(tool) + '…')
  const work = runUpstreamTool(tool).then(ok => {
    if (!ok) failedTools.add(tool)
    return ok
  }).finally(() => {
    toolChecks.delete(tool)
    setUpdate(tool)
    flushPendingRestartIfIdle()
  })
  toolChecks.set(tool, work)
  return work
}

function checkDesktopTools() {
  return Promise.all([checkDesktopTool('yt-dlp'), checkDesktopTool('ffmpeg')])
}

async function resolveDesktopTool(tool: DesktopTool, signal: AbortSignal) {
  const directory = app.getPath('userData')
  const found = await locateManagedTool(tool, directory, 'upstream-tools')
  if (found) return found
  await checkDesktopTool(tool)
  signal.throwIfAborted()
  const installed = await locateManagedTool(tool, directory, 'upstream-tools')
  if (installed) return installed
  throw new Error('HYDRA не смогла загрузить ' + tool + '. Проверьте интернет и повторите попытку.')
}

function resolveDesktopYtDlp(signal: AbortSignal) {
  if (app.isPackaged && process.platform === 'darwin') return resolveDesktopTool('yt-dlp', signal)
  return ensureYtDlp(status => sendToRenderer(IPC_CHANNELS.PROBE_STATUS, status), signal)
}

async function readClipboardUrl(): Promise<string | null> {
  try {
    const clipped = (await clipboard.readText()).trim()
    if (clipped && !/\s/.test(clipped) && isProbablyUrl(clipped)) {
      return clipped
    }
  } catch {
    // ignore clipboard errors
  }
  return null
}

function formatHistoryEntries(urls: string[]): HydraHistoryEntry[] {
  return urls.map(url => ({
    url,
    platformLabel: detectPlatform(url).label,
  }))
}

function abortActiveTask() {
  if (activeController) {
    activeController.abort()
    activeController = null
  }
}

function clearLastProbe() {
  if (lastProbe) {
    const infoPath = lastProbe.infoJsonPath
    lastProbe = null
    if (infoPath) void cleanupProbeInfo(infoPath)
  }
}

function assertTrustedSender(event: Electron.IpcMainInvokeEvent) {
  const senderUrl = event.senderFrame?.url ?? ''
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents || !senderUrl.startsWith(RENDERER_INDEX_HREF)) {
    throw new Error('Недопустимый источник IPC-запроса.')
  }
}

function applyNativeTheme(mode: ThemeMode) {
  nativeTheme.themeSource = mode === 'auto' ? 'system' : mode
}

function sendToRenderer(channel: string, ...args: unknown[]) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, ...args)
  }
}

function createWindow() {
  const settings = loadSettings()
  applyNativeTheme(settings.themeMode)

  mainWindow = new BrowserWindow({
    width: 540,
    height: 640,
    minWidth: 460,
    minHeight: 540,
    title: 'HYDRA',
    backgroundColor: '#111114',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? {x: 16, y: 16} : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.webContents.on('will-navigate', event => {
    event.preventDefault()
  })
  mainWindow.webContents.setWindowOpenHandler(() => ({action: 'deny'}))

  void mainWindow.loadFile(RENDERER_INDEX_PATH)

  mainWindow.on('closed', () => {
    abortActiveTask()
    clearLastProbe()
    mainWindow = null
  })
}

function registerIpcHandlers() {
  ipcMain.handle(IPC_CHANNELS.GET_INIT, async (event): Promise<HydraInitData> => {
    assertTrustedSender(event)
    const settings = loadSettings()
    return {
      version: VERSION,
      settings,
      displayOutDir: shortenPath(settings.outDir, os.homedir(), 48),
      history: formatHistoryEntries(loadHistory()),
      clipboardUrl: await readClipboardUrl(),
    }
  })

  ipcMain.handle(IPC_CHANNELS.CHECK_CLIPBOARD, async (event): Promise<string | null> => {
    assertTrustedSender(event)
    return readClipboardUrl()
  })

  ipcMain.handle(IPC_CHANNELS.PICK_FOLDER, async event => {
    assertTrustedSender(event)
    if (!mainWindow) return null
    const current = loadSettings()
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Выберите папку для сохранения',
      defaultPath: current.outDir,
      properties: ['openDirectory', 'createDirectory'],
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const updated = saveSettings({outDir: result.filePaths[0]})
    return {
      settings: updated,
      displayOutDir: shortenPath(updated.outDir, os.homedir(), 48),
    }
  })

  ipcMain.handle(IPC_CHANNELS.SET_THEME, (event, mode: unknown) => {
    assertTrustedSender(event)
    if (!isThemeMode(mode)) {
      throw new Error('Некорректная тема оформления.')
    }
    const updated = saveSettings({themeMode: mode})
    applyNativeTheme(updated.themeMode)
    return updated
  })

  ipcMain.handle(IPC_CHANNELS.PROBE, async (event, rawUrl: unknown): Promise<ProbeResponse> => {
    assertTrustedSender(event)
    if (appUpdateInstalling) throw new Error('Обновляется приложение HYDRA.')
    if (typeof rawUrl !== 'string' || !isProbablyUrl(rawUrl.trim())) {
      throw new Error('Вставьте корректную ссылку (http:// или https://).')
    }
    const url = rawUrl.trim()

    abortActiveTask()
    clearLastProbe()
    const controller = new AbortController()
    activeController = controller
    operationsInFlight += 1

    try {
      sendToRenderer(IPC_CHANNELS.PROBE_STATUS, 'подготовка…')
      const ytdlp = await resolveDesktopYtDlp(controller.signal)

      if (controller.signal.aborted) {
        throw new Error('Загрузка отменена.')
      }

      sendToRenderer(IPC_CHANNELS.PROBE_STATUS, 'получение данных о видео…')
      const {info, infoJsonPath} = await probe(ytdlp, url, controller.signal)
      if (controller.signal.aborted) {
        void cleanupProbeInfo(infoJsonPath)
        throw new Error('Загрузка отменена.')
      }

      const choices = buildChoices(info)
      lastProbe = {url, infoJsonPath, choices}

      return {
        url,
        title: info.title,
        uploader: info.uploader,
        duration: info.duration ? formatDuration(info.duration) : undefined,
        thumbnail: typeof info.thumbnail === 'string' && isHttpsUrl(info.thumbnail) ? info.thumbnail : undefined,
        platformLabel: detectPlatform(url).label,
        choices: choices.map((choice, index) => ({
          index,
          label: choice.label,
          kind: choice.kind,
        })),
      }
    } finally {
      if (activeController === controller) activeController = null
      operationsInFlight -= 1
      flushPendingRestartIfIdle()
    }
  })

  ipcMain.handle(IPC_CHANNELS.DOWNLOAD, async (event, rawChoiceIndex: unknown): Promise<DownloadResult> => {
    assertTrustedSender(event)
    if (appUpdateInstalling) throw new Error('Обновляется приложение HYDRA.')
    if (!lastProbe) {
      throw new Error('Сначала проанализируйте ссылку.')
    }
    if (
      typeof rawChoiceIndex !== 'number' ||
      !Number.isInteger(rawChoiceIndex) ||
      rawChoiceIndex < 0 ||
      rawChoiceIndex >= lastProbe.choices.length
    ) {
      throw new Error('Выбран некорректный формат загрузки.')
    }

    const choice = lastProbe.choices[rawChoiceIndex]!
    const {url, infoJsonPath} = lastProbe

    abortActiveTask()
    const controller = new AbortController()
    activeController = controller
    operationsInFlight += 1

    try {
      const ytdlp = await resolveDesktopYtDlp(controller.signal)

      const ffmpegLocation = app.isPackaged && process.platform === 'darwin'
        ? await resolveDesktopTool('ffmpeg', controller.signal)
        : await findFfmpeg()
      const settings = loadSettings()
      const outDir = settings.outDir
      await fs.mkdir(outDir, {recursive: true})

      const handlers = {
        onProgress: (progress: DownloadProgress) => {
          const percent = progress.totalBytes
            ? Math.max(0, Math.min(100, Math.round((progress.downloadedBytes / progress.totalBytes) * 100)))
            : null
          const payload: DownloadProgressEvent = {
            ...progress,
            percent,
            downloadedLabel: formatBytes(progress.downloadedBytes) || '0 B',
            totalLabel: progress.totalBytes ? formatBytes(progress.totalBytes) : '',
            speedLabel: progress.speed ? formatSpeed(progress.speed) : '',
            etaLabel: progress.eta ? formatEta(progress.eta) : '',
          }
          sendToRenderer(IPC_CHANNELS.DOWNLOAD_PROGRESS, payload)
        },
        onProcessing: () => {
          sendToRenderer(IPC_CHANNELS.DOWNLOAD_PROCESSING)
        },
      }

      const base = {ytdlp, ffmpegLocation, url, choice, outDir, reportStderrProgress: true}
      let filepath: string
      if (infoJsonPath) {
        try {
          filepath = await download({...base, infoJsonPath}, handlers, controller.signal)
        } catch (error) {
          if (controller.signal.aborted) throw error
          sendToRenderer(IPC_CHANNELS.DOWNLOAD_REFRESHING)
          filepath = await download(base, handlers, controller.signal)
        }
      } else {
        filepath = await download(base, handlers, controller.signal)
      }

      if (infoJsonPath) {
        void cleanupProbeInfo(infoJsonPath)
        if (lastProbe?.infoJsonPath === infoJsonPath) {
          lastProbe.infoJsonPath = ''
        }
      }

      lastFilepath = filepath
      const updatedHistory = addToHistory(url)
      return {
        filepath,
        displayFilepath: shortenPath(filepath, os.homedir(), 60),
        history: formatHistoryEntries(updatedHistory),
      }
    } finally {
      if (activeController === controller) activeController = null
      operationsInFlight -= 1
      flushPendingRestartIfIdle()
    }
  })

  ipcMain.handle(IPC_CHANNELS.CANCEL, event => {
    assertTrustedSender(event)
    abortActiveTask()
  })

  ipcMain.handle(IPC_CHANNELS.REVEAL_FILE, async (event, targetPath: unknown) => {
    assertTrustedSender(event)
    if (typeof targetPath !== 'string' || !lastFilepath || targetPath !== lastFilepath) {
      return
    }
    try {
      await fs.access(targetPath)
      shell.showItemInFolder(targetPath)
    } catch {
      await shell.openPath(loadSettings().outDir)
    }
  })

  ipcMain.handle(IPC_CHANNELS.OPEN_FOLDER, async event => {
    assertTrustedSender(event)
    const outDir = loadSettings().outDir
    await fs.mkdir(outDir, {recursive: true})
    await shell.openPath(outDir)
  })
}

if (gotSingleInstanceLock) {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    } else if (app.isReady()) {
      createWindow()
    }
  })

  void app.whenReady().then(() => {
    app.setName('HYDRA')
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
    session.defaultSession.setPermissionCheckHandler(() => false)
    void cleanupStaleTempFiles()

    registerIpcHandlers()
    createWindow()

    startupUpdateTimer = setTimeout(() => {
      void readUpdateConfig(process.resourcesPath).then(config => {
        if (quitting) return
        updateConfig = config
        prepareAppUpdates()
        void runBackgroundUpdateCheck()
      })
    }, STARTUP_UPDATE_DELAY_MS)
    periodicUpdateTimer = setInterval(() => {
      void runBackgroundUpdateCheck()
    }, PERIODIC_UPDATE_INTERVAL_MS)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow()
      }
    })
  })
}

app.on('before-quit', () => {
  quitting = true
  clearUpdateTimers()
  toolController.abort()
  updateController?.abort()
  updateController = null
  abortActiveTask()
  clearLastProbe()
})

app.on('window-all-closed', () => {
  abortActiveTask()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
