import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {pipeline} from 'node:stream/promises'
import {createGunzip} from 'node:zlib'
import {fileURLToPath} from 'node:url'
import {Arch, Platform, build} from 'electron-builder'

const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'))
const localFFmpeg = path.resolve('node_modules/ffmpeg-static/ffmpeg')
const ffmpegMeta = JSON.parse(fs.readFileSync('node_modules/ffmpeg-static/package.json', 'utf8'))
const toolConfig = JSON.parse(fs.readFileSync('scripts/pack-tools.json', 'utf8'))
const release = path.resolve('release')
const work = fs.mkdtempSync(path.join(root, '.hydra-pack-'))
const prepared = path.join(work, 'release')
fs.mkdirSync(prepared)
const choices = [
  {arch: 'x64', slice: 'x86_64', min: '13.0', builder: Arch.x64},
  {arch: 'arm64', slice: 'arm64', min: '15.0', builder: Arch.arm64},
]

function run(tool, args, options = {}) {
  return execFileSync(tool, args, {stdio: 'inherit', ...options})
}
function text(tool, args) {
  return execFileSync(tool, args, {encoding: 'utf8'}).trim()
}
function digest(filename) {
  return createHash('sha256').update(fs.readFileSync(filename)).digest('hex')
}
function pureArch(bin, slice) {
  return fs.existsSync(bin) && text('/usr/bin/lipo', ['-archs', bin]) === slice
}
function fetchAsset(url, dest) {
  run('/usr/bin/curl', ['--fail', '--silent', '--show-error', '--location', '--proto', '=https',
                        '--proto-redir', '=https', '--retry', '2', '--max-time', '150', '--output', dest, url])
}
async function ffmpegFor(entry) {
  const version = ffmpegMeta[ffmpegMeta.name]['binary-release-tag']
  const localHash = toolConfig.ffmpegBinaries?.[version]?.[entry.arch]
  if (localHash && pureArch(localFFmpeg, entry.slice) && digest(localFFmpeg) === localHash) return localFFmpeg
  if (!/^b[0-9.]+$/.test(version)) throw new Error('Unexpected ffmpeg-static release tag')
  const archive = path.join(work, 'ffmpeg-' + entry.arch + '.gz')
  const binary = path.join(work, 'ffmpeg-' + entry.arch)
  fetchAsset('https://github.com/eugeneware/ffmpeg-static/releases/download/' +
             version + '/ffmpeg-darwin-' + entry.arch + '.gz', archive)
  const expected = toolConfig.ffmpegArchives?.[version]?.[entry.arch]
  if (!expected || digest(archive) !== expected) throw new Error('Missing or wrong pinned ffmpeg archive checksum for ' + entry.arch)
  await pipeline(fs.createReadStream(archive), createGunzip(), fs.createWriteStream(binary, {mode: 0o755, flags: 'wx'}))
  if (!pureArch(binary, entry.slice)) throw new Error('Invalid ffmpeg architecture: ' + entry.arch)
  return binary
}
function ytdlpForSwift() {
  const candidate = process.env.HYDRA_YTDLP_BINARY ?? path.resolve('HydraSwift/.build/tool-smoke/yt-dlp')
  const out = fs.existsSync(candidate) ? candidate : path.join(work, 'yt-dlp')
  if (out !== candidate) fetchAsset(toolConfig.ytDlp.url, out)
  if (digest(out) !== toolConfig.ytDlp.sha256) throw new Error('Unexpected yt-dlp SHA-256')
  run('/usr/bin/lipo', ['-verify_arch', 'arm64', out])
  if (out !== candidate) fs.chmodSync(out, 0o755)
  return out
}

function knownGenerated(name) {
  return name === 'SHA256SUMS.txt' || name === '.DS_Store' ||
    /^HYDRA-\d+\.\d+\.\d+(-electron|-swift)?-(arm64|x64)\.dmg(\.blockmap)?$/.test(name)
}
async function packageElectron(entry, ffmpeg) {
  const dir = path.join(work, entry.arch)
  process.env.HYDRA_PACK_FFMPEG = ffmpeg
  try {
    await build({
      projectDir: root, publish: 'never',
      targets: Platform.MAC.createTarget('dir', entry.builder),
      config: {
        directories: {output: dir},
        mac: {minimumSystemVersion: entry.min, identity: null},
        npmRebuild: false,
      },
    })
  } finally { delete process.env.HYDRA_PACK_FFMPEG }
  const directory = fs.readdirSync(dir).find(name => /^mac(?:-|$)/.test(name) && fs.statSync(path.join(dir, name)).isDirectory())
  if (!directory) throw new Error('Missing staged Electron bundle for ' + entry.arch)
  const app = path.join(dir, directory, 'HYDRA.app')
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
  const tools = {}
  for (const entry of choices) tools[entry.arch] = await ffmpegFor(entry)
  const yt = ytdlpForSwift()
  for (const entry of choices) outputs.push(await packageElectron(entry, tools[entry.arch]))

  run('/bin/bash', ['script/build_and_run.sh', '--dmg'], {
    cwd: path.join(root, 'HydraSwift'),
    env: {...process.env, HYDRA_YTDLP_BINARY: yt, HYDRA_FFMPEG_BINARY: tools.arm64,
          HYDRA_TOOL_NOTICES: path.join(root, 'scripts', 'LOCAL-TOOL-NOTICES.txt')},
  })
  const swift = path.join(prepared, 'HYDRA-' + pkg.version + '-swift-arm64.dmg')
  fs.copyFileSync(path.resolve('HydraSwift/artifacts/HYDRA-Swift-arm64.dmg'), swift)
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
