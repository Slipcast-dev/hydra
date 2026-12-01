import assert from 'node:assert/strict'
import test from 'node:test'
import {detectPlatform, isHttpsUrl, isProbablyUrl} from './platforms.js'

test('isProbablyUrl and isHttpsUrl validate safe http(s) URLs and reject dangerous schemes or credentials', () => {
  assert.equal(isProbablyUrl('https://youtu.be/dQw4w9WgXcQ'), true)
  assert.equal(isProbablyUrl('http://example.com/video.mp4'), true)
  assert.equal(isHttpsUrl('https://i.ytimg.com/vi/abc/hqdefault.jpg'), true)
  assert.equal(isHttpsUrl('http://i.ytimg.com/vi/abc/hqdefault.jpg'), false)

  assert.equal(isProbablyUrl('javascript:alert(1)'), false)
  assert.equal(isProbablyUrl('file:///etc/passwd'), false)
  assert.equal(isProbablyUrl('https://user:pass@example.com/video'), false)
  assert.equal(isProbablyUrl('https://example.com/bad\nline'), false)
  assert.equal(isProbablyUrl(''), false)
})

test('detectPlatform identifies known platforms and falls back to hostname', () => {
  assert.equal(detectPlatform('https://www.youtube.com/watch?v=123').key, 'youtube')
  assert.equal(detectPlatform('https://x.com/user/status/1').key, 'x')
  assert.equal(detectPlatform('https://www.instagram.com/reel/abc').key, 'instagram')
  assert.equal(detectPlatform('https://www.threads.com/@user/post/1').key, 'threads')
  assert.equal(detectPlatform('https://vm.tiktok.com/abc').key, 'tiktok')
  assert.deepEqual(detectPlatform('https://media.example.org/watch'), {key: 'generic', label: 'media.example.org'})
})
