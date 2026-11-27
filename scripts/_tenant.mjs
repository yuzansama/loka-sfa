// Helper script admin: pilih company dari argumen, ambil URL/key dari TENANTS (.env.local)
// dan service key dari SERVICE_ROLE_KEY_<KODE> (.env.scripts.local).
// Pemakaian: node ... script.mjs <kode-company> [--domain email-domain]

export function loadTenant(code = process.argv[2]) {
  const tenants = JSON.parse(process.env.TENANTS ?? '[]')
  const t = tenants.find((x) => x.code === code)
  if (!t) {
    console.error(`Company "${code ?? ''}" tidak ada di TENANTS. Pilihan: ${tenants.map((x) => x.code).join(', ') || '(kosong)'}`)
    process.exit(1)
  }
  const envName = `SERVICE_ROLE_KEY_${t.code.toUpperCase().replace(/-/g, '_')}`
  return { ...t, service: process.env[envName], serviceEnv: envName }
}

/** Domain email user test. Default rutesales.test; company lain pakai --domain supaya akunnya beda. */
export function emailDomain() {
  const i = process.argv.indexOf('--domain')
  return i > 0 ? process.argv[i + 1] : 'rutesales.test'
}
