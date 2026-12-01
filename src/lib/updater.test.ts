import assert from 'node:assert/strict'
import test from 'node:test'
import {compareVersions, parseReleaseTagFromUrl} from './updater.js'

test('compareVersions compares yt-dlp calendar versions accurately', () => {
  assert.equal(compareVersions('2026.02.21', '2026.03.05'), -1)
  assert.equal(compareVersions('2026.03.05', '2026.02.21'), 1)
  assert.equal(compareVersions('2026.03.05', '2026.03.05'), 0)
  assert.equal(compareVersions('2026.03.05', '2026.03.05.1'), -1)
  assert.equal(compareVersions('v2026.03.05', '2026.03.05'), 0)
  assert.equal(compareVersions('2025.12.08', '2026.01.01'), -1)
})

test('parseReleaseTagFromUrl extracts GitHub release tags', () => {
  assert.equal(
    parseReleaseTagFromUrl('https://github.com/yt-dlp/yt-dlp/releases/tag/2026.03.17'),
    '2026.03.17',
  )
  assert.equal(
    parseReleaseTagFromUrl('https://github.com/yt-dlp/yt-dlp/releases/tag/2026.03.17.1?foo=bar'),
    '2026.03.17.1',
  )
  assert.equal(parseReleaseTagFromUrl('https://github.com/yt-dlp/yt-dlp/releases/latest'), null)
})
