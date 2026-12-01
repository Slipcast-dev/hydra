import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const releaseDir = path.resolve('release')
const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'))
const expectedDmgName = `${pkg.build.productName}-${pkg.version}-arm64.dmg`
const expectedDmgPath = path.join(releaseDir, expectedDmgName)
const electronBuilderBin = path.resolve('node_modules', '.bin', 'electron-builder')

fs.rmSync(releaseDir, {recursive: true, force: true})

execFileSync(electronBuilderBin, ['--mac', 'dmg', '--arm64'], {
  stdio: 'inherit',
})

if (!fs.existsSync(expectedDmgPath)) {
  throw new Error(`Expected DMG installer was not created at ${expectedDmgPath}`)
}

const hash = createHash('sha256')
hash.update(fs.readFileSync(expectedDmgPath))
const digest = hash.digest('hex')
const sumsPath = path.join(releaseDir, 'SHA256SUMS.txt')
fs.writeFileSync(sumsPath, `${digest}  ${expectedDmgName}\n`, 'utf8')

// Remove intermediate staging directories, blockmaps, and builder metadata
for (const entry of fs.readdirSync(releaseDir)) {
  if (entry === expectedDmgName || entry === 'SHA256SUMS.txt') continue
  fs.rmSync(path.join(releaseDir, entry), {recursive: true, force: true})
}

console.log(`[pack-mac] Created ${expectedDmgName} (sha256: ${digest}) and cleaned intermediate artifacts.`)
