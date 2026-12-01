import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {isProbablyUrl} from './platforms.js'

const HISTORY_FILE = path.join(os.homedir(), '.config', 'hydra', 'history.json')
const LIMIT = 50

export function loadHistory(filePath = HISTORY_FILE): string[] {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'))
    return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === 'string') : []
  } catch {
    return []
  }
}

/** Prepend a valid url (deduped, capped) and persist atomically. Returns the new list. */
export function addToHistory(url: string, filePath = HISTORY_FILE): string[] {
  const trimmed = url.trim()
  const current = loadHistory(filePath)
  if (!isProbablyUrl(trimmed)) return current

  const next = [trimmed, ...current.filter(entry => entry !== trimmed)].slice(0, LIMIT)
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
    // history is a nicety — never let it break a download
  }
  return next
}
