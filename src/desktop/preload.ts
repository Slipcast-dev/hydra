import {contextBridge, ipcRenderer} from 'electron'
import {IPC_CHANNELS, type DownloadProgressEvent, type HydraApi, type UpdateStatusEvent} from './types.js'
import type {ThemeMode} from '../theme.js'

function subscribe<T extends unknown[]>(channel: string, handler: (...args: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => {
    handler(...(args as T))
  }
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const api: HydraApi = {
  getInit: () => ipcRenderer.invoke(IPC_CHANNELS.GET_INIT),
  checkClipboard: () => ipcRenderer.invoke(IPC_CHANNELS.CHECK_CLIPBOARD),
  pickFolder: () => ipcRenderer.invoke(IPC_CHANNELS.PICK_FOLDER),
  setTheme: (mode: ThemeMode) => ipcRenderer.invoke(IPC_CHANNELS.SET_THEME, mode),
  probe: (url: string) => ipcRenderer.invoke(IPC_CHANNELS.PROBE, url),
  download: (choiceIndex: number) => ipcRenderer.invoke(IPC_CHANNELS.DOWNLOAD, choiceIndex),
  cancel: () => ipcRenderer.invoke(IPC_CHANNELS.CANCEL),
  revealFile: (filepath: string) => ipcRenderer.invoke(IPC_CHANNELS.REVEAL_FILE, filepath),
  openFolder: () => ipcRenderer.invoke(IPC_CHANNELS.OPEN_FOLDER),
  onProbeStatus: handler => subscribe<[string]>(IPC_CHANNELS.PROBE_STATUS, handler),
  onDownloadProgress: handler => subscribe<[DownloadProgressEvent]>(IPC_CHANNELS.DOWNLOAD_PROGRESS, handler),
  onDownloadProcessing: handler => subscribe<[]>(IPC_CHANNELS.DOWNLOAD_PROCESSING, handler),
  onDownloadRefreshing: handler => subscribe<[]>(IPC_CHANNELS.DOWNLOAD_REFRESHING, handler),
  onUpdateStatus: handler => subscribe<[UpdateStatusEvent]>(IPC_CHANNELS.UPDATE_STATUS, handler),
}

contextBridge.exposeInMainWorld('hydra', api)
