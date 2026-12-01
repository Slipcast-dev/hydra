export type Platform = {
  key: string
  label: string
}

const MAX_URL_LENGTH = 4096
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/

const PLATFORMS: Array<{hosts: string[]; platform: Platform}> = [
  {hosts: ['youtube.com', 'youtu.be', 'music.youtube.com'], platform: {key: 'youtube', label: 'YouTube'}},
  {hosts: ['x.com', 'twitter.com'], platform: {key: 'x', label: 'X / Twitter'}},
  {hosts: ['instagram.com'], platform: {key: 'instagram', label: 'Instagram'}},
  {hosts: ['threads.net', 'threads.com'], platform: {key: 'threads', label: 'Threads'}},
  {hosts: ['tiktok.com'], platform: {key: 'tiktok', label: 'TikTok'}},
  {hosts: ['vimeo.com'], platform: {key: 'vimeo', label: 'Vimeo'}},
  {hosts: ['twitch.tv'], platform: {key: 'twitch', label: 'Twitch'}},
  {hosts: ['reddit.com'], platform: {key: 'reddit', label: 'Reddit'}},
  {hosts: ['facebook.com', 'fb.watch'], platform: {key: 'facebook', label: 'Facebook'}},
]

export function detectPlatform(url: string): Platform {
  let hostname: string
  try {
    hostname = new URL(url).hostname.toLowerCase()
  } catch {
    return {key: 'unknown', label: 'Неизвестный сайт'}
  }

  for (const {hosts, platform} of PLATFORMS) {
    if (hosts.some(h => hostname === h || hostname.endsWith(`.${h}`))) {
      return platform
    }
  }

  return {key: 'generic', label: hostname}
}

function parseSafeUrl(input: string): URL | null {
  const trimmed = input.trim()
  if (!trimmed || trimmed.length > MAX_URL_LENGTH || CONTROL_CHARS.test(trimmed)) return null
  try {
    const parsed = new URL(trimmed)
    if (!parsed.hostname || parsed.username || parsed.password) return null
    return parsed
  } catch {
    return null
  }
}

export function isProbablyUrl(input: string): boolean {
  const parsed = parseSafeUrl(input)
  return parsed !== null && (parsed.protocol === 'http:' || parsed.protocol === 'https:')
}

export function isHttpsUrl(input: string): boolean {
  const parsed = parseSafeUrl(input)
  return parsed !== null && parsed.protocol === 'https:'
}
