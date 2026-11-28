import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cell, toCsv } from './csv.ts'

test('csv: format Excel Indonesia dan cegah rumus (CSV injection)', () => {
  assert.equal(cell(115000), '115000')
  assert.equal(cell(109250.5), '109250,50')
  assert.equal(cell(true), 'Ya')
  assert.equal(cell(null), '')
  assert.equal(cell('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`)
  assert.equal(cell('+62812'), "'+62812")
  assert.equal(cell('-10'), "'-10")
  assert.equal(cell('@SUM(A1)'), "'@SUM(A1)")
  assert.equal(cell('Toko; Jaya'), '"Toko; Jaya"')
  assert.equal(cell('baris\nbaru'), '"baris\nbaru"')
  assert.equal(toCsv(['a', 'b'], [[1, 'x']]), '﻿a;b\r\n1;x\r\n')
})
