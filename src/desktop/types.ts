import type {DownloadProgress} from '../lib/ytdlp.js'
import type {UpdateStatusEvent} from '../lib/updater.js'
import type {ThemeMode} from '../theme.js'
import type {HydraSettings} from '../lib/settings.js'

export type {UpdateStatusEvent}

export const IPC_CHANNELS = {
  GET_INIT: 'hydra:get-init',
  CHECK_CLIPBOARD: 'hydra:check-clipboard',
  PICK_FOLDER: 'hydra:pick-folder',
  SET_THEME: 'hydra:set-theme',
  PROBE: 'hydra:probe',
  DOWNLOAD: 'hydra:download',
  CANCEL: 'hydra:cancel',
  REVEAL_FILE: 'hydra:reveal-file',
  OPEN_FOLDER: 'hydra:open-folder',
  PROBE_STATUS: 'hydra:probe-status',
  DOWNLOAD_PROGRESS: 'hydra:download-progress',
  DOWNLOAD_PROCESSING: 'hydra:download-processing',
  DOWNLOAD_REFRESHING: 'hydra:download-refreshing',
  UPDATE_STATUS: 'hydra:update-status',
} as const

export type SanitizedChoice = {
  index: number
  label: string
  kind: 'video' | 'audio'
}

export type HydraHistoryEntry = {
  url: string
  platformLabel: string
}

export type HydraInitData = {
  version: string
  settings: HydraSettings
  displayOutDir: string
  history: HydraHistoryEntry[]
  clipboardUrl: string | null
}

export type ProbeResponse = {
  url: string
  title: string
  uploader?: string
  duration?: string
  thumbnail?: string
  platformLabel: string
  choices: SanitizedChoice[]
}

export type DownloadProgressEvent = DownloadProgress & {
  percent: number | null
  downloadedLabel: string
  totalLabel: string
  speedLabel: string
  etaLabel: string
}

export type DownloadResult = {
  filepath: string
  displayFilepath: string
  history: HydraHistoryEntry[]
}

export type HydraApi = {
  getInit: () => Promise<HydraInitData>
  checkClipboard: () => Promise<string | null>
  pickFolder: () => Promise<{settings: HydraSettings; displayOutDir: string} | null>
  setTheme: (mode: ThemeMode) => Promise<HydraSettings>
  probe: (url: string) => Promise<ProbeResponse>
  download: (choiceIndex: number) => Promise<DownloadResult>
  cancel: () => Promise<void>
  revealFile: (filepath: string) => Promise<void>
  openFolder: () => Promise<void>
  onProbeStatus: (handler: (status: string) => void) => () => void
  onDownloadProgress: (handler: (progress: DownloadProgressEvent) => void) => () => void
  onDownloadProcessing: (handler: () => void) => () => void
  onDownloadRefreshing: (handler: () => void) => () => void
  onUpdateStatus: (handler: (event: UpdateStatusEvent) => void) => () => void
}
