import path from 'node:path'
import {isThemeMode, type ThemeMode} from '../theme.js'

export type CliArgs = {
  help: boolean
  version: boolean
  initialUrl?: string
  themeMode?: ThemeMode
  outDir?: string
  error?: string
}

export function parseArgs(args: string[]): CliArgs {
  const result: CliArgs = {help: false, version: false}
  const positional: string[] = []

  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!
    if (arg === '-h' || arg === '--help') {
      result.help = true
    } else if (arg === '-v' || arg === '--version') {
      result.version = true
    } else if (arg === '--theme') {
      const value = args[++index]
      if (!value) return {...result, error: '--theme требует значение: auto, light или dark'}
      if (!isThemeMode(value)) {
        return {...result, error: `неизвестная тема «${value}» — используйте auto, light или dark`}
      }
      result.themeMode = value
    } else if (arg.startsWith('--theme=')) {
      const value = arg.slice('--theme='.length)
      if (!isThemeMode(value)) {
        return {...result, error: `неизвестная тема «${value}» — используйте auto, light или dark`}
      }
      result.themeMode = value
    } else if (arg === '-o' || arg === '--output') {
      const value = args[++index]
      if (!value) return {...result, error: '--output требует путь к папке'}
      result.outDir = path.resolve(value)
    } else if (arg.startsWith('--output=')) {
      const value = arg.slice('--output='.length)
      if (!value) return {...result, error: '--output требует путь к папке'}
      result.outDir = path.resolve(value)
    } else if (arg.startsWith('-')) {
      return {...result, error: `неизвестный параметр «${arg}»`}
    } else {
      positional.push(arg)
    }
  }

  if (positional.length > 1) return {...result, error: 'ожидается одна ссылка'}
  result.initialUrl = positional[0]
  return result
}
