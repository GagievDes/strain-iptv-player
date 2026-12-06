import assert from 'node:assert/strict'
import test from 'node:test'
import { hostAllowed, isBlockedHost, proxyUrl, rewritePlaylist } from './src/rewrite.js'

test('blocks private and metadata hosts', () => {
  assert.equal(isBlockedHost('localhost'), true)
  assert.equal(isBlockedHost('127.0.0.1'), true)
  assert.equal(isBlockedHost('10.1.2.3'), true)
  assert.equal(isBlockedHost('192.168.1.20'), true)
  assert.equal(isBlockedHost('169.254.169.254'), true)
  assert.equal(isBlockedHost('metadata.google.internal'), true)
  assert.equal(isBlockedHost('203.0.113.10'), false)
  assert.equal(isBlockedHost('cdn.example.com'), false)
})

test('allowlist matches the host and its subdomains', () => {
  assert.equal(hostAllowed('player.example.com', ''), true)
  assert.equal(hostAllowed('player.example.com', 'example.com'), true)
  assert.equal(hostAllowed('example.com', 'example.com'), true)
  assert.equal(hostAllowed('other.test', 'example.com'), false)
})

test('rewrites playlist lines and URI attributes through the worker', () => {
  const playlist = [
    '#EXTM3U',
    '#EXT-X-KEY:METHOD=AES-128,URI="keys/seg.key"',
    '#EXT-X-MAP:URI="init.mp4"',
    'segment1.ts',
    'https://cdn.example.com/live/2.ts',
  ].join('\n')
  const rewritten = rewritePlaylist(
    playlist,
    'http://provider.example/live/user/pass/index.m3u8',
    'https://relay.example.workers.dev',
  )
  assert.match(rewritten, /URI="https:\/\/relay\.example\.workers\.dev\/\?url=/)
  assert.match(rewritten, /segment1\.ts/)
  assert.match(rewritten, /https%3A%2F%2Fcdn\.example\.com%2Flive%2F2\.ts/)
  const segmentLine = rewritten.split('\n').find((line) => line.includes('segment1.ts'))
  assert.ok(segmentLine)
  const roundTrip = new URL(segmentLine).searchParams.get('url')
  assert.equal(roundTrip, 'http://provider.example/live/user/pass/segment1.ts')
  assert.equal(
    proxyUrl('https://relay.example.workers.dev/', 'http://provider.example/a.ts'),
    'https://relay.example.workers.dev/?url=http%3A%2F%2Fprovider.example%2Fa.ts',
  )
})
