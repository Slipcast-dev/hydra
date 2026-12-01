import {createRequire} from 'node:module'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, shell} from 'electron'
import {formatBytes, formatDuration, formatEta, formatSpeed, shortenPath} from '../lib/format.js'
import {addToHistory, loadHistory} from '../lib/history.js'
import {detectPlatform, isProbablyUrl} from '../lib/platforms.js'
import {loadSettings, saveSettings} from '../lib/settings.js'
import {checkAndUpdateLibraries} from '../lib/updater.js'
import {
  buildChoices,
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
const VERSION: string = createRequire(import.meta.url)('../../package.json').version

let mainWindow: BrowserWindow | null = null
let activeController: AbortController | null = null
let updateController: AbortController | null = null
let cachedYtDlp = ''
let lastFilepath: string | null = null
let updateInFlight = false
let pendingRestartVersion: string | null = null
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

function triggerAutoRestart(version?: string) {
  if (restartTimer) return
  pendingRestartVersion = null
  sendToRenderer(IPC_CHANNELS.UPDATE_STATUS, {
    phase: 'restarting',
    message: `Библиотеки обновлены${version ? ` (yt-dlp ${version})` : ''} — перезапуск HYDRA…`,
    version,
  })
  restartTimer = setTimeout(() => {
    clearUpdateTimers()
    app.relaunch()
    app.exit(0)
  }, AUTO_RESTART_DELAY_MS)
}

function flushPendingRestartIfIdle() {
  if (!activeController && pendingRestartVersion) {
    const version = pendingRestartVersion
    pendingRestartVersion = null
    triggerAutoRestart(version)
  }
}

async function runBackgroundUpdateCheck() {
  if (updateInFlight || pendingRestartVersion || restartTimer) return
  updateInFlight = true
  const controller = new AbortController()
  updateController = controller

  try {
    const result = await checkAndUpdateLibraries(
      event => sendToRenderer(IPC_CHANNELS.UPDATE_STATUS, event),
      controller.signal,
    )
    if (controller.signal.aborted) return

    if (result.updated && result.needsRestart) {
      if (result.binaryPath) {
        cachedYtDlp = result.binaryPath
      } else {
        cachedYtDlp = ''
      }
      if (activeController) {
        pendingRestartVersion = result.toVersion ?? 'latest'
        sendToRenderer(IPC_CHANNELS.UPDATE_STATUS, {
          phase: 'updated',
          message: 'Библиотеки обновлены — перезапуск после завершения загрузки…',
          version: result.toVersion ?? undefined,
        })
      } else {
        triggerAutoRestart(result.toVersion ?? undefined)
      }
    } else {
      sendToRenderer(IPC_CHANNELS.UPDATE_STATUS, {phase: 'idle', message: ''})
    }
  } catch {
    // Background update check is best-effort and silent on network/offline errors
    sendToRenderer(IPC_CHANNELS.UPDATE_STATUS, {phase: 'idle', message: ''})
  } finally {
    if (updateController === controller) {
      updateController = null
    }
    updateInFlight = false
  }
}

function readClipboardUrl(): string | null {
  try {
    const clipped = clipboard.readText().trim()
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

  void mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'))

  mainWindow.on('closed', () => {
    abortActiveTask()
    mainWindow = null
  })
}

function registerIpcHandlers() {
  ipcMain.handle(IPC_CHANNELS.GET_INIT, (): HydraInitData => {
    const settings = loadSettings()
    return {
      version: VERSION,
      settings,
      displayOutDir: shortenPath(settings.outDir, os.homedir(), 48),
      history: formatHistoryEntries(loadHistory()),
      clipboardUrl: readClipboardUrl(),
    }
  })

  ipcMain.handle(IPC_CHANNELS.CHECK_CLIPBOARD, (): string | null => {
    return readClipboardUrl()
  })

  ipcMain.handle(IPC_CHANNELS.PICK_FOLDER, async () => {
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

  ipcMain.handle(IPC_CHANNELS.SET_THEME, (_event, mode: unknown) => {
    if (!isThemeMode(mode)) {
      throw new Error('Некорректная тема оформления.')
    }
    const updated = saveSettings({themeMode: mode})
    applyNativeTheme(updated.themeMode)
    return updated
  })

  ipcMain.handle(IPC_CHANNELS.PROBE, async (_event, rawUrl: unknown): Promise<ProbeResponse> => {
    if (typeof rawUrl !== 'string' || !isProbablyUrl(rawUrl.trim())) {
      throw new Error('Вставьте корректную ссылку (http:// или https://).')
    }
    const url = rawUrl.trim()

    abortActiveTask()
    const controller = new AbortController()
    activeController = controller

    try {
      sendToRenderer(IPC_CHANNELS.PROBE_STATUS, 'подготовка…')
      const ytdlp =
        cachedYtDlp ||
        (await ensureYtDlp(status => sendToRenderer(IPC_CHANNELS.PROBE_STATUS, status), controller.signal))
      cachedYtDlp = ytdlp

      if (controller.signal.aborted) {
        throw new Error('Загрузка отменена.')
      }

      sendToRenderer(IPC_CHANNELS.PROBE_STATUS, 'получение данных о видео…')
      const {info, infoJsonPath} = await probe(ytdlp, url, controller.signal)
      if (controller.signal.aborted) {
        throw new Error('Загрузка отменена.')
      }

      const choices = buildChoices(info)
      lastProbe = {url, infoJsonPath, choices}

      return {
        url,
        title: info.title,
        uploader: info.uploader,
        duration: info.duration ? formatDuration(info.duration) : undefined,
        thumbnail: typeof info.thumbnail === 'string' && isProbablyUrl(info.thumbnail) ? info.thumbnail : undefined,
        platformLabel: detectPlatform(url).label,
        choices: choices.map((choice, index) => ({
          index,
          label: choice.label,
          kind: choice.kind,
        })),
      }
    } finally {
      if (activeController === controller) {
        activeController = null
        flushPendingRestartIfIdle()
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.DOWNLOAD, async (_event, rawChoiceIndex: unknown): Promise<DownloadResult> => {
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

    try {
      const ytdlp =
        cachedYtDlp ||
        (await ensureYtDlp(status => sendToRenderer(IPC_CHANNELS.PROBE_STATUS, status), controller.signal))
      cachedYtDlp = ytdlp

      const ffmpegLocation = await findFfmpeg()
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

      const base = {ytdlp, ffmpegLocation, url, choice, outDir}
      let filepath: string
      try {
        filepath = await download({...base, infoJsonPath}, handlers, controller.signal)
      } catch (error) {
        if (controller.signal.aborted) throw error
        sendToRenderer(IPC_CHANNELS.DOWNLOAD_REFRESHING)
        filepath = await download(base, handlers, controller.signal)
      }

      lastFilepath = filepath
      const updatedHistory = addToHistory(url)
      return {
        filepath,
        displayFilepath: shortenPath(filepath, os.homedir(), 60),
        history: formatHistoryEntries(updatedHistory),
      }
    } finally {
      if (activeController === controller) {
        activeController = null
        flushPendingRestartIfIdle()
      }
    }
  })

  ipcMain.handle(IPC_CHANNELS.CANCEL, () => {
    abortActiveTask()
  })

  ipcMain.handle(IPC_CHANNELS.REVEAL_FILE, async (_event, targetPath: unknown) => {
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

  ipcMain.handle(IPC_CHANNELS.OPEN_FOLDER, async () => {
    const outDir = loadSettings().outDir
    await fs.mkdir(outDir, {recursive: true})
    await shell.openPath(outDir)
  })
}

void app.whenReady().then(() => {
  app.setName('HYDRA')
  registerIpcHandlers()
  createWindow()

  startupUpdateTimer = setTimeout(() => {
    void runBackgroundUpdateCheck()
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

app.on('before-quit', () => {
  clearUpdateTimers()
  updateController?.abort()
  updateController = null
  abortActiveTask()
})

app.on('window-all-closed', () => {
  abortActiveTask()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
