'use strict'

const {execFileSync} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

// Match builder-util's Arch enum values: 1 -> x64, 3 -> arm64
const ARCH_MAP = {
  1: 'x64',
  3: 'arm64',
}

const LIPO_ARCH_MAP = {
  x64: 'x86_64',
  arm64: 'arm64',
}

function getBinaryArchs(binaryPath) {
  return execFileSync('lipo', ['-archs', binaryPath], {encoding: 'utf8'}).trim().split(/\s+/).filter(Boolean)
}

/**
 * Ensure bundled ffmpeg-static matches the target macOS architecture (e.g. arm64 when
 * cross-building Apple Silicon builds on an Intel Mac, or vice versa).
 * @param {import('electron-builder').BeforePackContext} context
 */
exports.default = async function beforePack(context) {
  if (context.electronPlatformName !== 'darwin') return

  const targetArch = ARCH_MAP[context.arch]
  if (!targetArch) return

  const expectedLipoArch = LIPO_ARCH_MAP[targetArch]
  const appDir = context.packager?.appDir || context.packager?.projectDir || process.cwd()
  const ffmpegDir = path.join(appDir, 'node_modules', 'ffmpeg-static')
  const ffmpegBin = path.join(ffmpegDir, 'ffmpeg')
  const installScript = path.join(ffmpegDir, 'install.js')

  if (!fs.existsSync(installScript)) {
    throw new Error(`ffmpeg-static install script not found at ${installScript}`)
  }

  if (fs.existsSync(ffmpegBin)) {
    const currentArchs = getBinaryArchs(ffmpegBin)
    if (currentArchs.includes(expectedLipoArch) && currentArchs.length === 1) {
      return
    }
    console.log(
      `[beforePack] ffmpeg-static arch is [${currentArchs.join(', ')}], replacing with darwin-${targetArch}...`,
    )
    for (const file of [ffmpegBin, `${ffmpegBin}.README`, `${ffmpegBin}.LICENSE`]) {
      fs.rmSync(file, {force: true})
    }
  }

  execFileSync(process.execPath, [installScript], {
    cwd: ffmpegDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      npm_config_platform: 'darwin',
      npm_config_arch: targetArch,
    },
  })

  if (!fs.existsSync(ffmpegBin)) {
    throw new Error(`[beforePack] ffmpeg-static binary missing after install at ${ffmpegBin}`)
  }

  const verifiedArchs = getBinaryArchs(ffmpegBin)
  if (!verifiedArchs.includes(expectedLipoArch)) {
    throw new Error(
      `[beforePack] Expected ffmpeg-static arch ${expectedLipoArch}, got [${verifiedArchs.join(', ')}]`,
    )
  }

  console.log(`[beforePack] Verified ffmpeg-static arch: ${verifiedArchs.join(', ')}`)
}
