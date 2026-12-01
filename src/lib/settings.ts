import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {isThemeMode, type ThemeMode} from '../theme.js'

export const DEFAULT_OUT_DIR = path.join(os.homedir(), 'Downloads')
export const SETTINGS_FILE = path.join(os.homedir(), '.config', 'hydra', 'settings.json')

export type HydraSettings = {
  outDir: string
  themeMode: ThemeMode
}

function defaultSettings(): HydraSettings {
  return {
    outDir: DEFAULT_OUT_DIR,
    themeMode: 'auto',
  }
}

/** Load persisted HYDRA settings, falling back to safe defaults on missing or corrupt files. */
export function loadSettings(filePath = SETTINGS_FILE): HydraSettings {
  const defaults = defaultSettings()
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>
    const outDir = typeof raw?.outDir === 'string' && raw.outDir.trim() ? raw.outDir.trim() : defaults.outDir
    const themeMode = isThemeMode(raw?.themeMode) ? raw.themeMode : defaults.themeMode
    return {outDir, themeMode}
  } catch {
    return defaults
  }
}

/** Merge and persist partial HYDRA settings atomically with private permissions. */
export function saveSettings(partial: Partial<HydraSettings>, filePath = SETTINGS_FILE): HydraSettings {
  const current = loadSettings(filePath)
  const next: HydraSettings = {
    outDir:
      typeof partial.outDir === 'string' && partial.outDir.trim() ? partial.outDir.trim() : current.outDir,
    themeMode: isThemeMode(partial.themeMode) ? partial.themeMode : current.themeMode,
  }
  const tmpPath = `${filePath}.${process.pid}.tmp`
  try {
    fs.mkdirSync(path.dirname(filePath), {recursive: true, mode: 0o700})
    fs.writeFileSync(tmpPath, `${JSON.stringify(next, null, 2)}\n`, {mode: 0o600})
    fs.renameSync(tmpPath, filePath)
  } catch {
    try {
      fs.rmSync(tmpPath, {force: true})
    } catch {
      // ignore cleanup errors
    }
    // settings persistence failure should not crash the app
  }
  return next
}
