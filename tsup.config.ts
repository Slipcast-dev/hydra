import fs from 'node:fs'
import path from 'node:path'
import {defineConfig} from 'tsup'

export default defineConfig([
  {
    entry: {cli: 'src/cli.tsx'},
    format: ['esm'],
    target: 'node20',
    treeshake: true,
    clean: false,
    banner: {js: '#!/usr/bin/env node'},
  },
  {
    entry: {'desktop/main': 'src/desktop/main.ts'},
    format: ['esm'],
    target: 'node20',
    treeshake: true,
    clean: false,
    external: ['electron', 'ffmpeg-static'],
    onSuccess: async () => {
      fs.cpSync(path.resolve('src/desktop/renderer'), path.resolve('dist/desktop/renderer'), {
        recursive: true,
      })
    },
  },
  {
    entry: {'desktop/preload': 'src/desktop/preload.ts'},
    format: ['cjs'],
    target: 'node20',
    treeshake: true,
    clean: false,
    external: ['electron'],
    outExtension: () => ({js: '.cjs'}),
  },
])
