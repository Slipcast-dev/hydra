import {createHash, createPrivateKey, createPublicKey, sign, timingSafeEqual} from 'node:crypto'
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
  fs.renameSync(stage, output)
  console.log('Prepared signed installer metadata: ' + path.relative(root, output))
} finally { fs.rmSync(stage, {recursive: true, force: true}) }
