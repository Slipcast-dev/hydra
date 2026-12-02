import {createHash, createPrivateKey, createPublicKey, sign, timingSafeEqual} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
const appVersion = JSON.parse(fs.readFileSync('package.json', 'utf8')).version
const tag = process.argv[2] ?? 'v' + appVersion
if (!/^\d{1,4}(\.\d{1,4}){2,3}$/.test(appVersion) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/.test(tag)) {
  throw new Error('Invalid release tag or version')
}
const dir = path.resolve('update-assets')
const output = path.join(dir, tag)
if (fs.existsSync(output)) throw new Error('Update assets already exist for this tag; do not silently replace signed metadata')
const keyPath = process.env.HYDRA_TOOL_PRIVATE_KEY_FILE ?? path.join(os.homedir(), '.config', 'hydra-signing', 'project-ed25519.pem')
const info = fs.lstatSync(keyPath)
if (!info.isFile() || (info.mode & 0o077) !== 0 || info.uid !== process.getuid()) throw new Error('Insecure signing key permissions')
const key = createPrivateKey(fs.readFileSync(keyPath))
if (key.asymmetricKeyType !== 'ed25519') throw new Error('Wrong project key type')
const pin = Buffer.from(fs.readFileSync('scripts/update-public-key.txt', 'utf8').trim(), 'base64')
const publicKey = createPublicKey(key).export({type: 'spki', format: 'der'}).subarray(-32)
if (pin.length !== 32 || !timingSafeEqual(publicKey, pin)) throw new Error('Private key does not match the public key in this build')

const sums = fs.readFileSync('release/SHA256SUMS.txt', 'utf8')
const official = JSON.parse(fs.readFileSync('scripts/pack-tools.json', 'utf8')).ytDlp
const toolVersion = new URL(official.url).pathname.split('/').at(-2)
if (!/^\d{1,4}(\.\d{1,4}){2,3}$/.test(toolVersion ?? '')) throw new Error('The upstream tool must be pinned to a numeric version')
const tools = process.env.HYDRA_PUBLIC_RELEASE_TOOLS
if (!tools) throw new Error('Set HYDRA_PUBLIC_RELEASE_TOOLS to the directory with redistributable FFmpeg binaries and source archive')
const ffmpegVersion = '8.0.2'
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const base = 'https://github.com/Slipcast-dev/hydra/releases/download/' + tag + '/'
const write = (folder, filename, version, asset, digest) => {
  const payload = Buffer.from(JSON.stringify({version, url: base + asset, sha256: digest}))
  const signature = sign(null, payload, key)
  fs.writeFileSync(path.join(folder, filename), JSON.stringify({payload: payload.toString('base64'),
                   signature: signature.toString('base64')}, null, 2) + '\n', {flag: 'wx'})
}
fs.mkdirSync(dir, {mode: 0o700, recursive: true})
const stage = fs.mkdtempSync(path.join(dir, '.stage-'))
try {
  for (const variant of ['electron-x64', 'swift-arm64']) {
    const asset = 'HYDRA-' + appVersion + '-' + variant + '.dmg'
    const digest = sha(path.join('release', asset))
    if (!sums.split(/\r?\n/).includes(digest + '  ' + asset)) throw new Error('Installer checksum mismatch: ' + asset)
    write(stage, 'hydra-' + variant + '-dmg.json', appVersion, asset, digest)
  }
  const tool = path.join(stage, 'yt-dlp')
  const verifiedTool = process.env.HYDRA_YTDLP_BINARY
  if (verifiedTool) fs.copyFileSync(path.resolve(verifiedTool), tool)
  else execFileSync('/usr/bin/curl', ['--fail', '--silent', '--show-error', '--location',
    '--proto', '=https', '--proto-redir', '=https', '--max-time', '100', '--output', tool, official.url])
  const digest = sha(tool)
  if (digest !== official.sha256) throw new Error('Official yt-dlp checksum mismatch')
  write(stage, 'hydra-tools.json', toolVersion, 'yt-dlp', digest)
  for (const [arch, slice] of [['x64', 'x86_64'], ['arm64', 'arm64']]) {
    const name = 'ffmpeg-macos-' + arch
    const source = path.resolve(tools, 'ffmpeg-' + slice)
    const output = execFileSync('/usr/bin/lipo', ['-archs', source], {encoding: 'utf-8'}).trim()
    if (output !== slice) throw new Error('Unexpected FFmpeg architecture: ' + output)
    const content = fs.readFileSync(source)
    for (const flag of ['--enable-gpl', '--enable-nonfree']) {
      if (content.includes(Buffer.from(flag))) throw new Error('Unapproved FFmpeg configuration: ' + flag)
    }
    const version = execFileSync(source, ['-version'], {encoding: 'utf-8', timeout: 15_000}).split(/\s+/)[2]
    if (version !== ffmpegVersion) throw new Error('Unexpected FFmpeg version: ' + version)
    const asset = path.join(stage, name)
    fs.copyFileSync(source, asset)
    write(stage, 'hydra-ffmpeg-' + arch + '.json', ffmpegVersion, name, sha(asset))
  }
  const sourceArchive = 'HYDRA-' + appVersion + '-third-party-sources.tar.gz'
  fs.copyFileSync(path.resolve(tools, sourceArchive), path.join(stage, sourceArchive))
  fs.renameSync(stage, output)
  console.log('Prepared signed metadata, tool assets, and source archive: ' + path.relative(root, output))
} finally { fs.rmSync(stage, {recursive: true, force: true}) }
