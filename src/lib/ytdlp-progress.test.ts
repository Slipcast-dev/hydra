import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {download, type DownloadProgress} from './ytdlp.js'

const skip = process.platform === 'win32'
const choice = {label: 'fixture', kind: 'video' as const, args: []}
const resolveOutput = [
  'while [ "$#" -gt 0 ] && [ "$1" != "-o" ]; do shift; done',
  '[ "$#" -gt 1 ] || exit 1',
  'file="$(dirname "$2")/mock-video.mp4"',
  '',
].join('\n')

test('desktop reports split stderr progress and publishes the completed file without overwriting',
  {skip}, async context => {
    const folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'hydra-progress-')))
    context.after(() => fs.rm(folder, {recursive: true, force: true}))
    const bin = path.join(folder, 'fixture')
    await fs.writeFile(bin, '#!/bin/sh\n' + resolveOutput +
      "printf 'HYDRA|1024' >&2\nsleep 0.05\nprintf '|NA|NA|512|NA\\n' >&2\n" +
      "printf '%s' 'new download' > \"$file\"\nprintf 'HYDRA-FILE|\"%s\"\\n' \"$file\"\n" +
      "printf 'HYDRA-FILE|\"/not-a-result.mp4\"\\n' >&2\n", {mode: 0o700})
    const opts = {ytdlp: bin, url: 'https://example.net/video', outDir: folder, choice}
    const events: DownloadProgress[] = []
    const handlers = {onProgress: (progress: DownloadProgress) => { events.push(progress) }, onProcessing: () => {}}
    const existing = path.join(folder, 'mock-video.mp4')
    await fs.writeFile(existing, 'previous download')
    const completed = await download({...opts, reportStderrProgress: true}, handlers)
    assert.equal(completed, path.join(folder, 'mock-video (1).mp4'))
    assert.equal(await fs.readFile(existing, 'utf8'), 'previous download')
    assert.equal(await fs.readFile(completed, 'utf8'), 'new download')
    assert.equal(events[0]?.downloadedBytes, 1024)
    assert.equal(events[0]?.totalBytes, undefined)
    events.length = 0
    assert.equal(await download(opts, handlers), path.join(folder, 'mock-video (2).mp4'))
    assert.deepEqual(events, [])
    assert.ok((await fs.readdir(folder)).every(name => !name.startsWith('.hydra-download-')))
  })

test('cancel removes job staging and preserves previously downloaded media', {skip}, async context => {
  const folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'hydra-cancel-')))
  context.after(() => fs.rm(folder, {recursive: true, force: true}))
  const existing = path.join(folder, 'mock-video.mp4')
  await fs.writeFile(existing, 'previous download')
  const bin = path.join(folder, 'fixture')
  await fs.writeFile(bin, '#!/bin/sh\n' + resolveOutput +
    "printf '%s' 'partial' > \"$file.part\"\nprintf 'HYDRA|10|50|NA|NA|NA\\n'\nexec sleep 5\n", {mode: 0o700})
  const controller = new AbortController()
  const opts = {ytdlp: bin, url: 'https://example.net/video', outDir: folder, choice}
  await assert.rejects(download(opts, {
    onProgress: () => controller.abort(),
    onProcessing: () => {},
  }, controller.signal), /Загрузка отменена/)
  assert.equal(await fs.readFile(existing, 'utf8'), 'previous download')
  assert.deepEqual((await fs.readdir(folder)).sort(), ['fixture', 'mock-video.mp4'])
})
