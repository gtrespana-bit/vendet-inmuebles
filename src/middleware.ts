import createMiddleware from 'next-intl/middleware'
import { routing } from './i18n/routing'
import { CIUDADES_SEO } from './lib/ubicaciones-seo'
import { SITE_URL } from './lib/seo-metadata'
import { NextResponse, type NextRequest } from 'next/server'

// REMOVED: Supabase auth middleware was causing Edge Runtime errors
// because @supabase/ssr uses Node.js APIs not available in Edge Runtime.
// Auth se verifica en el servidor (layouts de /admin y /dashboard + API routes).

const nextIntlMiddleware = createMiddleware(routing)

// Slugs de ciudad válidos (landings SEO /{ciudad}) — datos puros, seguros para Edge.
const CITY_SLUGS = new Set(CIUDADES_SEO.map((c) => c.slug))

// Segmentos únicos válidos que NO son ciudades (páginas estáticas y privadas).
const STATIC_SEGMENTS = new Set([
  'catalogo', 'mapa', 'buscar', 'comparar', 'asesores', 'blog', 'como-funciona', 'como-instalar-app',
  'contacto', 'creditos', 'pagos', 'planes', 'sobre-nosotros', 'faq',
  'terminos-y-condiciones', 'politica-de-privacidad', 'publicar', 'publicar-inmueble',
  'offline',
  // Privadas (el acceso real lo controlan los layouts de servidor y las API)
  'admin', 'dashboard', 'chat', 'mi-perfil', 'eliminar-cuenta',
  'login', 'register', 'iniciar-sesion', 'registrarse', 'reset-password',
  'confirm', 'confirmacion',
  // Rutas con segundo segmento dinámico
  'inmueble', 'vendedor', 'propiedades', 'invitacion',
])

/**
 * En producción, cualquier ruta de un solo segmento que no sea página válida
 * ni ciudad conocida devuelve 404 REAL desde el middleware.
 * (notFound() tras un rewrite de middleware devuelve 200 = soft-404, que daña el SEO.)
 * En desarrollo se permite todo (páginas test-*, diagnostico, etc.).
 */
function notFoundResponse(): NextResponse {
  return new NextResponse('Not Found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}

export default async function middleware(request: NextRequest) {
  // 1. Detect locale from URL pathname FIRST
  const pathnameLocale = request.nextUrl.pathname.split('/')[1]

  // Type guard para validar el locale - SOLO 'es' y 'en' son válidos
  const isValidLocale = (locale: string): locale is 'es' | 'en' => {
    return locale === 'es' || locale === 'en'
  }

  const locale: 'es' | 'en' = isValidLocale(pathnameLocale) ? pathnameLocale : routing.defaultLocale

  // 1b. Redirigir rutas heredadas del antiguo marketplace genérico hacia las rutas inmobiliarias canónicas
  const segments = request.nextUrl.pathname.split('/').filter(Boolean)
  const restSegments = segments[0] === 'es' || segments[0] === 'en' ? segments.slice(1) : segments
  if (restSegments.length === 1) {
    const first = restSegments[0].toLowerCase()
    const prefix = locale === 'en' ? '/en' : ''
    if (first === 'publicar') {
      const dest = request.nextUrl.clone()
      dest.pathname = `${prefix}/publicar-inmueble`
      return NextResponse.redirect(dest, 308)
    }
    if (first === 'buscar') {
      const dest = request.nextUrl.clone()
      dest.pathname = `${prefix}/catalogo`
      return NextResponse.redirect(dest, 308)
    }
  }

  // 2. 404 duro en producción para slugs de un solo segmento desconocidos
  if (process.env.NODE_ENV === 'production') {
    const segments = request.nextUrl.pathname.split('/').filter(Boolean)
    const rest = segments[0] === 'es' || segments[0] === 'en' ? segments.slice(1) : segments
    if (rest.length === 1) {
      const seg = decodeURIComponent(rest[0]).toLowerCase()
      if (!STATIC_SEGMENTS.has(seg) && !CITY_SLUGS.has(seg)) {
        return notFoundResponse()
      }
    }
  }

  // 3. Inject locale header directly on NextRequest
  request.headers.set('x-detected-locale', locale)

  // 4. Apply next-intl routing only (no Supabase blocking)
  const intlResponse = nextIntlMiddleware(request)

  // 4b. Cabeceras Link hreflang coherentes con el HTML y con `sitemap.xml`.
  // next-intl emite `hreflang="es"` / `hreflang="en"` (sin región) y con barra
  // final en la raíz, mientras que `buildPageAlternates()` emite `es-VE` /
  // `en-US` / `x-default` y canónicas sin barra final. Google exige que las
  // anotaciones hreflang coincidan en todos los canales; con las dos versiones
  // conviviendo, descartaba las anotaciones por contradictorias. Esta cabecera
  // sobrescribe la de next-intl con exactamente los mismos valores del HTML.
  const isEnPath = request.nextUrl.pathname === '/en' || request.nextUrl.pathname.startsWith('/en/')
  const isEsPath = request.nextUrl.pathname === '/es' || request.nextUrl.pathname.startsWith('/es/')
  const cleanPath = isEnPath || isEsPath ? request.nextUrl.pathname.slice(3) || '/' : request.nextUrl.pathname
  const esUrl = `${SITE_URL}${cleanPath === '/' ? '' : cleanPath}`
  const enUrl = `${SITE_URL}/en${cleanPath === '/' ? '' : cleanPath}`
  intlResponse.headers.set(
    'Link',
    [
      `<${esUrl}>; rel="alternate"; hreflang="es-VE"`,
      `<${enUrl}>; rel="alternate"; hreflang="en-US"`,
      `<${esUrl}>; rel="alternate"; hreflang="x-default"`,
    ].join(', ')
  )

  return intlResponse
}

export const config = {
  matcher: [
    '/((?!api|_next|_vercel|.*\\..*|.*route\\.ts$).*)',
  ],
}
