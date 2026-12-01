import assert from 'node:assert/strict'
import test from 'node:test'
import {compareVersions, parseReleaseTagFromUrl, parseSha256Sums} from './updater.js'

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

test('parseSha256Sums extracts normalized sha256 digest for target asset', () => {
  const macHash = 'A'.repeat(64)
  const linuxHash = '1'.repeat(64)
  const manifest = [
    '# yt-dlp checksums',
    `${linuxHash}  yt-dlp_linux`,
    `${macHash} *yt-dlp_macos`,
    'invalid-line',
  ].join('\n')

  assert.equal(parseSha256Sums(manifest, 'yt-dlp_macos'), 'a'.repeat(64))
  assert.equal(parseSha256Sums(manifest, 'yt-dlp_linux'), linuxHash)
  assert.equal(parseSha256Sums(manifest, 'yt-dlp.exe'), null)
})
