'use strict'

const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

// builder-util Arch enum: 3 -> arm64
const ARM64_ARCH_ID = 3

function getBinaryArchs(binaryPath) {
  return execFileSync('lipo', ['-archs', binaryPath], {encoding: 'utf8'}).trim().split(/\s+/).filter(Boolean)
}

/**
 * Enforce native Apple Silicon (arm64: M1/M2/M3/M4/M5) packaging and ensure
 * bundled ffmpeg-static is a pure darwin-arm64 Mach-O binary.
 * @param {import('electron-builder').BeforePackContext} context
 */
exports.default = async function beforePack(context) {
  if (context.electronPlatformName !== 'darwin') return

  if (context.arch !== ARM64_ARCH_ID) {
    throw new Error('HYDRA macOS installer supports Apple Silicon (arm64: M1–M5) only.')
  }

  const appDir = context.packager?.appDir || context.packager?.projectDir || process.cwd()
  const ffmpegDir = path.join(appDir, 'node_modules', 'ffmpeg-static')
  const ffmpegBin = path.join(ffmpegDir, 'ffmpeg')
  const installScript = path.join(ffmpegDir, 'install.js')

  if (!fs.existsSync(installScript)) {
    throw new Error(`ffmpeg-static install script not found at ${installScript}`)
  }

  let needsInstall = !fs.existsSync(ffmpegBin)
  if (!needsInstall) {
    const currentArchs = getBinaryArchs(ffmpegBin)
    if (currentArchs.length !== 1 || currentArchs[0] !== 'arm64') {
      console.log(`[beforePack] ffmpeg-static arch is [${currentArchs.join(', ')}], replacing with darwin-arm64...`)
      for (const file of [ffmpegBin, `${ffmpegBin}.README`, `${ffmpegBin}.LICENSE`]) {
        fs.rmSync(file, {force: true})
      }
      needsInstall = true
    }
  }

  if (needsInstall) {
    execFileSync(process.execPath, [installScript], {
      cwd: ffmpegDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        npm_config_platform: 'darwin',
        npm_config_arch: 'arm64',
      },
    })
  }

  if (!fs.existsSync(ffmpegBin)) {
    throw new Error(`[beforePack] ffmpeg-static binary missing after install at ${ffmpegBin}`)
  }

  const verifiedArchs = getBinaryArchs(ffmpegBin)
  if (verifiedArchs.length !== 1 || verifiedArchs[0] !== 'arm64') {
    throw new Error(`[beforePack] Expected pure arm64 ffmpeg-static binary, got [${verifiedArchs.join(', ')}]`)
  }

  // Strip non-runtime docs/examples from ffmpeg-static before packing
  for (const extra of ['ffmpeg.README', 'example.js', 'test.js', 'readme.md', 'README.md']) {
    fs.rmSync(path.join(ffmpegDir, extra), {force: true})
  }

  console.log(`[beforePack] Verified pure Apple Silicon ffmpeg-static arch: ${verifiedArchs.join(', ')}`)
}
