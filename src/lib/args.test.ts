import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import {parseArgs} from './args.js'
import {isThemeMode, nextThemeMode, themeFor} from '../theme.js'

test('parses a url and a spaced theme option without confusing the value for the url', () => {
  assert.deepEqual(parseArgs(['--theme', 'light', 'https://example.com/video']), {
    help: false,
    version: false,
    themeMode: 'light',
    initialUrl: 'https://example.com/video',
  })
})

test('parses an equals-style theme option after the url', () => {
  assert.deepEqual(parseArgs(['https://example.com/video', '--theme=dark']), {
    help: false,
    version: false,
    themeMode: 'dark',
    initialUrl: 'https://example.com/video',
  })
})

test('parses -o, --output, and --output= directory options', () => {
  assert.equal(parseArgs(['-o', './videos']).outDir, path.resolve('./videos'))
  assert.equal(parseArgs(['--output', './media', 'https://example.com/v']).outDir, path.resolve('./media'))
  assert.equal(parseArgs(['--output=./clips']).outDir, path.resolve('./clips'))
})

test('rejects missing, invalid, and unknown options', () => {
  assert.match(parseArgs(['--theme']).error ?? '', /требует значение/)
  assert.match(parseArgs(['--output']).error ?? '', /требует путь/)
  assert.match(parseArgs(['--output=']).error ?? '', /требует путь/)
  assert.match(parseArgs(['--theme', 'sepia']).error ?? '', /неизвестная тема/)
  assert.match(parseArgs(['--wat']).error ?? '', /неизвестный параметр/)
  assert.match(parseArgs(['one', 'two']).error ?? '', /ожидается одна ссылка/)
})

test('recognizes only supported modes and cycles through all of them', () => {
  assert.equal(isThemeMode('auto'), true)
  assert.equal(isThemeMode('light'), true)
  assert.equal(isThemeMode('dark'), true)
  assert.equal(isThemeMode('sepia'), false)
  assert.equal(nextThemeMode('auto'), 'light')
  assert.equal(nextThemeMode('light'), 'dark')
  assert.equal(nextThemeMode('dark'), 'auto')
})

test('auto delegates to terminal colors while forced modes own the full surface', () => {
  assert.deepEqual(themeFor('auto'), {
    mode: 'auto',
    primary: undefined,
    gray: undefined,
    dark: undefined,
    background: undefined,
    dimSecondary: true,
    inverseButton: true,
  })

  assert.equal(themeFor('light').background, '#ffffff')
  assert.equal(themeFor('light').primary, '#18181b')
  assert.equal(themeFor('dark').background, '#18181b')
  assert.equal(themeFor('dark').primary, '#ffffff')
})
