import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findTenant, issuedBy, type Tenant } from './tenants.ts'

const loka: Tenant = { code: 'loka', nama: 'Loka', url: 'http://127.0.0.1:54321', key: 'sb_publishable_x' }
const demo: Tenant = { code: 'demo', nama: 'Demo', url: 'http://127.0.0.1:55321/', key: 'sb_publishable_y' }
const hosted: Tenant = { code: 'acme', nama: 'Acme', url: 'https://abcdefghijklmnop.supabase.co', key: 'sb_publishable_z' }

test('issuedBy: token hanya sah untuk Auth company yang menerbitkannya', () => {
  assert.equal(issuedBy(loka, 'http://127.0.0.1:54321/auth/v1'), true)
  assert.equal(issuedBy(demo, 'http://127.0.0.1:55321/auth/v1'), true) // URL dengan "/" di akhir tetap cocok
  assert.equal(issuedBy(hosted, 'https://abcdefghijklmnop.supabase.co/auth/v1'), true)
  assert.equal(issuedBy(demo, 'http://127.0.0.1:54321/auth/v1'), false) // token loka di company demo
  assert.equal(issuedBy(hosted, 'https://zzzzzzzzzzzzzzzz.supabase.co/auth/v1'), false)
  assert.equal(issuedBy(loka, undefined), false)
  assert.equal(issuedBy(loka, 'supabase-demo'), false)
})

test('findTenant: kode tidak valid atau tidak terdaftar → null', () => {
  process.env.TENANTS = JSON.stringify([loka, hosted])
  assert.equal(findTenant('loka')?.nama, 'Loka')
  assert.equal(findTenant('demo'), null)
  assert.equal(findTenant('LOKA'), null)
  assert.equal(findTenant('../x'), null)
  assert.equal(findTenant(undefined), null)
})

test('secret opsional: company tanpa secret tetap valid', () => {
  process.env.TENANTS = JSON.stringify([loka, { ...hosted, secret: 'sb_secret_test_value' }])
  assert.equal(findTenant('loka')?.secret, undefined)
  assert.equal(findTenant('acme')?.secret, 'sb_secret_test_value')
})
