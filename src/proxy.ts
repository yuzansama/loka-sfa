import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { authCookieName, findTenant, issuedBy, TENANT_COOKIE } from './lib/tenants'

// Refresh sesi Supabase milik company yang dipilih & proteksi route. Cek role dilakukan di halaman (requireRole).
export async function proxy(request: NextRequest) {
  const isLogin = request.nextUrl.pathname === '/login'
  const tenant = findTenant(request.cookies.get(TENANT_COOKIE)?.value)
  if (!tenant) return isLogin ? NextResponse.next({ request }) : NextResponse.redirect(new URL('/login', request.url))

  let response = NextResponse.next({ request })
  const supabase = createServerClient(tenant.url, tenant.key, {
    cookieOptions: { name: authCookieName(tenant) },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
        Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v))
      },
    },
  })

  const { data } = await supabase.auth.getClaims()
  // Sesi hanya sah kalau token diterbitkan oleh Auth company ini (cegah cookie company ditukar).
  const loggedIn = Boolean(data?.claims) && issuedBy(tenant, data?.claims.iss)

  if (!loggedIn && !isLogin) {
    return NextResponse.redirect(new URL('/login', request.url))
  }
  return response
}

export const config = {
  // File PWA harus bisa diambil tanpa login (service worker, manifest, ikon, halaman offline).
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|sw.js|manifest.webmanifest|pwa-icon|apple-icon|offline|lapangan|.well-known).*)'],
}
