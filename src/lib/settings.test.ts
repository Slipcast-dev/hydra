import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {DEFAULT_OUT_DIR, loadSettings, saveSettings} from './settings.js'

test('loadSettings returns defaults when settings file does not exist', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hydra-settings-'))
  try {
    const filePath = path.join(tmpDir, 'missing.json')
    assert.deepEqual(loadSettings(filePath), {
      outDir: DEFAULT_OUT_DIR,
      themeMode: 'auto',
    })
  } finally {
    fs.rmSync(tmpDir, {recursive: true, force: true})
  }
})

test('saveSettings persists outDir and themeMode and ignores invalid values', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hydra-settings-'))
  try {
    const filePath = path.join(tmpDir, 'nested', 'settings.json')
    const saved = saveSettings({outDir: '/tmp/hydra-downloads', themeMode: 'dark'}, filePath)
    assert.deepEqual(saved, {
      outDir: '/tmp/hydra-downloads',
      themeMode: 'dark',
    })
    assert.deepEqual(loadSettings(filePath), saved)

    const updated = saveSettings({outDir: '   '}, filePath)
    assert.equal(updated.outDir, '/tmp/hydra-downloads')
    assert.equal(updated.themeMode, 'dark')

    if (process.platform !== 'win32') {
      const mode = fs.statSync(filePath).mode & 0o777
      assert.equal(mode, 0o600)
    }
  } finally {
    fs.rmSync(tmpDir, {recursive: true, force: true})
  }
})
