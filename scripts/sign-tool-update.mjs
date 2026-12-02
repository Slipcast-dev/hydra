import fs from 'node:fs'
import {createHash, createPrivateKey, sign} from 'node:crypto'

const [binary, version, url] = process.argv.slice(2)
const keyPath = process.env.HYDRA_TOOL_PRIVATE_KEY_FILE
if (!binary || !keyPath || !version || !/^\d{1,4}(\.\d{1,4}){2,3}$/.test(version) || !url) {
  throw new Error('Usage: HYDRA_TOOL_PRIVATE_KEY_FILE=... node scripts/sign-tool-update.mjs BIN VERSION URL')
}
const parsed = new URL(url)
if (parsed.protocol !== 'https:' || parsed.host !== 'github.com' || parsed.username || parsed.password ||
    parsed.search || parsed.hash || !/^\/slipcast-dev\/hydra\/releases\/download\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/i.test(parsed.pathname)) {
  throw new Error('Use an immutable asset URL in Slipcast-dev/hydra GitHub Releases')
}
const identity = createPrivateKey(fs.readFileSync(keyPath))
if (identity.asymmetricKeyType !== 'ed25519') throw new Error('An Ed25519 private key is required')
const sha256 = createHash('sha256').update(fs.readFileSync(binary)).digest('hex')
const payload = Buffer.from(JSON.stringify({version, url, sha256}))
const signature = sign(null, payload, identity)
process.stdout.write(JSON.stringify({payload: payload.toString('base64'), signature: signature.toString('base64')}, null, 2) + '\n')
