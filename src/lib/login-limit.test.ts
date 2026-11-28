import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clientIp, overLimit } from './login-limit.ts'

test('overLimit: 5 gagal per email+IP atau 30 per IP', () => {
  assert.equal(overLimit(4, 29), false)
  assert.equal(overLimit(5, 5), true)
  assert.equal(overLimit(0, 30), true)
})

test('clientIp: entri pertama x-forwarded-for, lalu x-real-ip', () => {
  assert.equal(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })), '203.0.113.7')
  assert.equal(clientIp(new Headers({ 'x-real-ip': '198.51.100.2' })), '198.51.100.2')
  assert.equal(clientIp(new Headers()), 'unknown')
})
