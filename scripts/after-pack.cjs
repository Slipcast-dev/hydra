'use strict'

const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

function getBinaryArchs(binaryPath) {
  return execFileSync('lipo', ['-archs', binaryPath], {encoding: 'utf8'}).trim().split(/\s+/).filter(Boolean)
}

/**
 * Verify macOS 15.0+ minimum system version, verify pure Apple Silicon (arm64)
 * binaries, and apply/verify ad-hoc code signature required on Apple Silicon.
 * @param {import('electron-builder').AfterPackContext} context
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return

  const productFilename = context.packager.appInfo.productFilename
  const appPath = path.join(context.appOutDir, `${productFilename}.app`)
  const infoPlist = path.join(appPath, 'Contents', 'Info.plist')
  const mainBinary = path.join(appPath, 'Contents', 'MacOS', productFilename)
  const ffmpegBinary = path.join(
    appPath,
    'Contents',
    'Resources',
    'app.asar.unpacked',
    'node_modules',
    'ffmpeg-static',
    'ffmpeg',
  )

  const minOs = execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Print :LSMinimumSystemVersion', infoPlist], {
    encoding: 'utf8',
  }).trim()
  if (minOs !== '15.0') {
    throw new Error(`[afterPack] Expected LSMinimumSystemVersion=15.0, got "${minOs}"`)
  }

  for (const [label, binPath] of [
    [productFilename, mainBinary],
    ['ffmpeg-static', ffmpegBinary],
  ]) {
    if (!fs.existsSync(binPath)) {
      throw new Error(`[afterPack] Expected binary not found: ${binPath}`)
    }
    const archs = getBinaryArchs(binPath)
    if (archs.length !== 1 || archs[0] !== 'arm64') {
      throw new Error(`[afterPack] Expected pure arm64 for ${label}, got [${archs.join(', ')}]`)
    }
  }

  execFileSync('codesign', ['--force', '--sign', '-', ffmpegBinary], {stdio: 'inherit'})
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], {stdio: 'inherit'})
  execFileSync('codesign', ['--verify', '--deep', '--strict', appPath], {stdio: 'inherit'})

  console.log(`[afterPack] Verified LSMinimumSystemVersion=${minOs}, pure arm64 binaries, and valid ad-hoc signature`)
}
