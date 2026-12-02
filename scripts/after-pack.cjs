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
  if (context.arch !== Arch.x64) throw new Error('The Electron installer targets Intel x64 only')
  const mode = {slice: 'x86_64', os: '13.0'}
  const product = context.packager.appInfo.productFilename
  const app = path.join(context.appOutDir, product + '.app')
  const contents = path.join(app, 'Contents')
  const resources = path.join(contents, 'Resources')
  const asar = require('@electron/asar')
  if (asar.listPackage(path.join(resources, 'app.asar')).some(name => /(?:^|[/\\])(?:ffmpeg|ffprobe|yt-dlp)(?:\.exe)?$/iu.test(name)) ||
      fs.existsSync(path.join(resources, 'Tools', 'yt-dlp'))) {
    throw new Error('Desktop installers must not contain external media executables')
  }
  fs.mkdirSync(path.join(resources, "Tools"), {recursive: true})
  fs.copyFileSync(path.join(context.packager.projectDir, "scripts", "fetch-macos-tool.sh"), path.join(resources, "Tools", "fetch-macos-tool.sh"))
  execFileSync('/bin/bash', [
    path.join(context.packager.projectDir, 'scripts', 'build-upstream-verifier.sh'),
    'amd64', path.join(resources, 'Tools'),
  ], {stdio: 'inherit'})
  const feed = "https://github.com/Slipcast-dev/hydra/releases/latest/download/"
  const toolKey = process.env.HYDRA_PACK_UPDATE_KEY
  if (!toolKey) throw new Error("Missing update project key")
  fs.writeFileSync(path.join(resources, "hydra-updates.json"), JSON.stringify({
    ...(process.env.HYDRA_SIGN_IDENTITY
      ? {electronFeed: feed + "hydra-electron-x64.json"}
      : {installerFeed: feed + "hydra-electron-x64-dmg.json"}),
    toolKey,
  }))
  const min = output('/usr/libexec/PlistBuddy', ['-c', 'Print :LSMinimumSystemVersion', path.join(contents, 'Info.plist')])
  if (min !== mode.os) throw new Error('Unexpected LSMinimumSystemVersion: ' + min)
  const runtime = path.join(contents, 'Frameworks', 'Electron Framework.framework', 'Electron Framework')
  for (const bin of [path.join(contents, 'MacOS', product), runtime]) {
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
  if (!process.env.HYDRA_SIGN_IDENTITY) {
    execFileSync('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', app], {stdio: 'inherit'})
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app], {stdio: 'inherit'})
  }
  console.log('Verified ' + mode.slice + ' and macOS ' + min)
}
