import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {download, type DownloadProgress} from './ytdlp.js'

test('desktop reports split stderr progress with unknown total but takes the result path only from stdout',
  {skip: process.platform === 'win32'}, async context => {
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'hydra-progress-'))
    context.after(() => fs.rm(folder, {recursive: true, force: true}))
    const bin = path.join(folder, 'fixture')
    await fs.writeFile(bin, "#!/bin/sh\nprintf 'HYDRA|1024' >&2\nsleep 0.05\nprintf '|NA|NA|512|NA\\n' >&2\nprintf '%s\\n' '/mock-video.mp4'\nprintf '%s\\n' '/not-a-result.mp4' >&2\n", {mode: 0o700})
    const opts = {
      ytdlp: bin, url: 'https://example.net/video', outDir: folder,
      choice: {label: 'fixture', kind: 'video' as const, args: []},
    }
    const events: DownloadProgress[] = []
    const handlers = {onProgress: (progress: DownloadProgress) => { events.push(progress) }, onProcessing: () => {}}
    assert.equal(await download({...opts, reportStderrProgress: true}, handlers), '/mock-video.mp4')
    assert.equal(events[0]?.downloadedBytes, 1024)
    assert.equal(events[0]?.totalBytes, undefined)
    events.length = 0
    assert.equal(await download(opts, handlers), '/mock-video.mp4')
    assert.deepEqual(events, [])
  })
