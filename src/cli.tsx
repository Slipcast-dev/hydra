import React from 'react'
import {createRequire} from 'node:module'
import {render} from 'ink'
import {App, type Outcome} from './app.js'
import {captureFrames} from './lib/click-map.js'
import {parseArgs} from './lib/args.js'
import {readClipboard} from './lib/clipboard.js'
import {isProbablyUrl} from './lib/platforms.js'
import {loadSettings} from './lib/settings.js'

// read at runtime from the shipped package.json so npm version bumps
// can't drift from a hardcoded constant
const VERSION: string = createRequire(import.meta.url)('../package.json').version

const HELP = `
  HYDRA — загрузчик видео и аудио. вставь. выбери. готово.

  Использование
    $ hydra [url]

  Примеры
    $ hydra https://youtu.be/dQw4w9WgXcQ
    $ hydra https://x.com/user/status/123456 -o ~/Videos
    $ hydra                                 (запросит ссылку)

  Параметры
    -o, --output <папка>  папка сохранения (по умолчанию ~/Downloads)
    --theme <режим>       тема для запуска: auto, light или dark
    -h, --help            показать справку
    -v, --version         показать версию

  Работает на базе yt-dlp — YouTube, X, Instagram, Threads, TikTok и 1800+ сайтов.
`

const args = parseArgs(process.argv.slice(2))

if (args.error) {
  console.error(`hydra: ${args.error}\nИспользуйте «hydra --help» для справки.`)
  process.exit(1)
}

if (args.help) {
  console.log(HELP)
  process.exit(0)
}

if (args.version) {
  console.log(VERSION)
  process.exit(0)
}

const settings = loadSettings()
const initialUrl = args.initialUrl
const initialThemeMode = args.themeMode ?? settings.themeMode
const outDir = args.outDir ?? settings.outDir

const isTTY = Boolean(process.stdout.isTTY)

// no url given — offer the clipboard url (⇥ to paste) when it already holds one
let clipboardUrl: string | undefined
if (!initialUrl && isTTY) {
  const clipped = readClipboard().trim()
  // reject multi-line clipboard content — new URL() silently strips newlines
  if (clipped && !/\s/.test(clipped) && isProbablyUrl(clipped)) clipboardUrl = clipped
}
const enterAltScreen = () => process.stdout.write('\x1b[?1049h\x1b[H')
// also switch mouse tracking off — a crash can skip React effect cleanup
const leaveAltScreen = () => process.stdout.write('\x1b[?1006l\x1b[?1000l\x1b[?1049l')

if (isTTY) {
  enterAltScreen()
  process.on('exit', leaveAltScreen)
  // restore the terminal BEFORE a crash prints, or the stack trace is
  // wiped along with the alternate screen and the app looks like it
  // silently quit
  for (const event of ['uncaughtException', 'unhandledRejection'] as const) {
    process.on(event, (error: unknown) => {
      leaveAltScreen()
      console.error(error)
      process.exit(1)
    })
  }
}

let outcome: Outcome = {}
const {waitUntilExit} = render(
  <App
    initialUrl={initialUrl}
    clipboardUrl={clipboardUrl}
    initialThemeMode={initialThemeMode}
    outDir={outDir}
    onOutcome={result => (outcome = result)}
  />,
  // keep a copy of every frame so clicks can be hit-tested against it
  {stdout: captureFrames(process.stdout)},
)

await waitUntilExit()

if (isTTY) leaveAltScreen()
if (outcome.filepath) {
  console.log(`✓ сохранено → ${outcome.filepath}`)
}
