import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    '.next/**', 'out/**', 'build/**', 'next-env.d.ts',
    // bukan kode app: prototype acuan & catatan Craft Anything
    'prototype/**', 'capture/**', 'checks/**', 'inbox/**', 'investigation.cany/**', 'supabase/**',
  ]),
])
