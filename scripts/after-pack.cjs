'use strict'

const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const {Arch} = require('electron-builder')

function output(bin, args) {
  return execFileSync(bin, args, {encoding: 'utf8'}).trim()
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return
  const mode = context.arch === Arch.x64 ? {slice: 'x86_64', os: '13.0'}
    : context.arch === Arch.arm64 ? {slice: 'arm64', os: '15.0'} : null
  if (!mode) throw new Error('Unsupported HYDRA macOS architecture')
  const product = context.packager.appInfo.productFilename
  const app = path.join(context.appOutDir, product + '.app')
  const contents = path.join(app, 'Contents')
  const ffmpeg = path.join(contents, 'Resources', 'app.asar.unpacked', 'node_modules', 'ffmpeg-static', 'ffmpeg')
  const stagedFFmpeg = process.env.HYDRA_PACK_FFMPEG
  if (stagedFFmpeg) {
    if (output('/usr/bin/lipo', ['-archs', stagedFFmpeg]) !== mode.slice) throw new Error('Wrong staged ffmpeg architecture')
    fs.mkdirSync(path.dirname(ffmpeg), {recursive: true})
    fs.rmSync(ffmpeg, {force: true})
    fs.copyFileSync(stagedFFmpeg, ffmpeg)
    fs.chmodSync(ffmpeg, 0o755)
  }
  const min = output('/usr/libexec/PlistBuddy', ['-c', 'Print :LSMinimumSystemVersion', path.join(contents, 'Info.plist')])
  if (min !== mode.os) throw new Error('Unexpected LSMinimumSystemVersion: ' + min)
  const runtime = path.join(contents, 'Frameworks', 'Electron Framework.framework', 'Electron Framework')
  for (const bin of [path.join(contents, 'MacOS', product), runtime, ffmpeg]) {
    if (output('/usr/bin/lipo', ['-archs', bin]) !== mode.slice) throw new Error('Architecture mismatch: ' + bin)
    const deployment = output('/usr/bin/otool', ['-l', bin]).match(/(?:minos|version)\s+(\d+)(?:\.\d+)?(?:\.\d+)?/g) ?? []
    const minos = deployment.find(line => line.startsWith('minos'))
    if (!minos) {
      const legacy = output('/usr/bin/otool', ['-l', bin]).match(/LC_VERSION_MIN_MACOSX\s+cmdsize\s+\d+\s+version\s+(\d+)/)
      if (!legacy || Number(legacy[1]) > Number(mode.os.split('.')[0])) throw new Error('Cannot verify deployment target: ' + bin)
    } else if (Number(minos.match(/\d+/)[0]) > Number(mode.os.split('.')[0])) {
      throw new Error('Binary needs a newer macOS: ' + bin)
    }
  }
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', ffmpeg], {stdio: 'inherit'})
  execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', app], {stdio: 'inherit'})
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app], {stdio: 'inherit'})
  console.log('Verified ' + mode.slice + ', macOS ' + min + ', and local ad-hoc signature')
}
