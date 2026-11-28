import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clientIp, overLimit, serverBusy } from './login-limit.ts'

test('overLimit: 5 gagal per email+IP; tanpa batas per IP saja (CGNAT, SC-02)', () => {
  assert.equal(overLimit(4), false)
  assert.equal(overLimit(5), true)
})

test('clientIp: entri pertama x-forwarded-for, lalu x-real-ip', () => {
  assert.equal(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })), '203.0.113.7')
  assert.equal(clientIp(new Headers({ 'x-real-ip': '198.51.100.2' })), '198.51.100.2')
  assert.equal(clientIp(new Headers()), 'unknown')
})

test('serverBusy: rate limit, 5xx, dan jaringan tidak dihitung sebagai login gagal (SC-06)', () => {
  assert.equal(serverBusy({ status: 400 }), false) // invalid_credentials
  assert.equal(serverBusy({ status: 422 }), false)
  assert.equal(serverBusy({ status: 429 }), true)
  assert.equal(serverBusy({ status: 503 }), true)
  assert.equal(serverBusy({ status: 0 }), true) // AuthRetryableFetchError
  assert.equal(serverBusy({}), true)
})
