import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {Arch, Platform, build} from 'electron-builder'

const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const release = path.resolve('release')
const signingIdentity = process.env.HYDRA_SIGN_IDENTITY || null
if (signingIdentity && !signingIdentity.startsWith('Developer ID Application:')) throw new Error('Use a Developer ID Application identity, or omit HYDRA_SIGN_IDENTITY for local builds')
const releaseToolFeed = 'https://github.com/Slipcast-dev/hydra/releases/latest/download/hydra-tools.json'
const projectKey = fs.readFileSync('scripts/update-public-key.txt', 'utf8').trim()
if (Buffer.from(projectKey, 'base64').length !== 32 || Buffer.from(projectKey, 'base64').toString('base64') !== projectKey) throw new Error('Invalid project update pin')
const work = fs.mkdtempSync(path.join(root, '.hydra-pack-'))
const prepared = path.join(work, 'release')
fs.mkdirSync(prepared)
const intel = {arch: 'x64', slice: 'x86_64', min: '13.0', builder: Arch.x64}

function run(tool, args, options = {}) {
  return execFileSync(tool, args, {stdio: 'inherit', ...options})
}
function digest(filename) {
  return createHash('sha256').update(fs.readFileSync(filename)).digest('hex')
}
function knownGenerated(name) {
  return name === 'SHA256SUMS.txt' || name === '.DS_Store' ||
    /^HYDRA-\d+\.\d+\.\d+(-electron|-swift)?-(arm64|x64)\.dmg(\.blockmap)?$/.test(name)
}
async function packageElectron(entry) {
  const dir = path.join(work, entry.arch)
  process.env.HYDRA_PACK_UPDATE_KEY = projectKey
  try {
    await build({
      projectDir: root, publish: 'never',
      targets: Platform.MAC.createTarget('dir', entry.builder),
      config: {
        directories: {output: dir},
        mac: {minimumSystemVersion: entry.min, identity: signingIdentity, hardenedRuntime: Boolean(signingIdentity), notarize: false},
        npmRebuild: false,
      },
    })
  } finally { delete process.env.HYDRA_PACK_UPDATE_KEY }
  const directory = fs.readdirSync(dir).find(name => /^mac(?:-|$)/.test(name) && fs.statSync(path.join(dir, name)).isDirectory())
  if (!directory) throw new Error('Missing staged Electron bundle for ' + entry.arch)
  const app = path.join(dir, directory, 'HYDRA.app')
  run('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])
  const dmG = path.join(prepared, 'HYDRA-' + pkg.version + '-electron-' + entry.arch + '.dmg')
  run('/usr/bin/hdiutil', ['create', '-volname', 'HYDRA', '-srcfolder', app, '-format', 'UDZO', dmG])
  run('/usr/bin/hdiutil', ['verify', dmG])
  return dmG
}

const outputs = []
let oldMoved = false
const old = path.join(work, 'previous')
try {
  if (fs.existsSync(release)) {
    const unexpected = fs.readdirSync(release).filter(name => !knownGenerated(name))
    if (unexpected.length) throw new Error('Refusing to replace non-build files in release/: ' + unexpected.join(', '))
  }
  outputs.push(await packageElectron(intel))

  const swiftWork = path.join(work, 'swift-artifacts')
  run('/bin/bash', ['scripts/build-swift.sh', '--dmg'], {
    cwd: root,
    env: {...process.env, HYDRA_SWIFT_ARTIFACTS: swiftWork, HYDRA_YTDLP_BINARY: "", HYDRA_FFMPEG_BINARY: "", HYDRA_FFPROBE_BINARY: "",
          HYDRA_TOOL_UPDATE_URL: releaseToolFeed,
          HYDRA_FFMPEG_UPDATE_URL: "https://github.com/Slipcast-dev/hydra/releases/latest/download/hydra-ffmpeg-arm64.json",
          HYDRA_TOOL_UPDATE_PUBLIC_KEY: projectKey,
          HYDRA_INSTALLER_UPDATE_URL: signingIdentity ? '' : 'https://github.com/Slipcast-dev/hydra/releases/latest/download/hydra-swift-arm64-dmg.json',
          HYDRA_TOOL_NOTICES: ""},
  })
  const swift = path.join(prepared, 'HYDRA-' + pkg.version + '-swift-arm64.dmg')
  fs.copyFileSync(path.join(swiftWork, 'HYDRA-Swift-arm64.dmg'), swift)
  run('/usr/bin/hdiutil', ['verify', swift])
  outputs.push(swift)
  fs.writeFileSync(path.join(prepared, 'SHA256SUMS.txt'), outputs.map(file =>
    digest(file) + '  ' + path.basename(file)).join('\n') + '\n')

  if (fs.existsSync(release)) { fs.renameSync(release, old); oldMoved = true }
  try { fs.renameSync(prepared, release) }
  catch (error) { if (oldMoved) { fs.renameSync(old, release); oldMoved = false } throw error }
  console.log('Prepared and verified: ' + outputs.map(file => path.basename(file)).join(', '))
} finally {
  // Retain rollback files if an interrupted move ever leaves no release directory.
  if (!oldMoved || fs.existsSync(release)) fs.rmSync(work, {recursive: true, force: true})
  else console.error('Previous release preserved in ' + old)
}
