import type { Viewport } from 'next'
import { getLocale } from 'next-intl/server'
import {
  GA4_MEASUREMENT_ID,
  GA4_SCRIPT_PATH,
  buildGa4BootstrapScript,
  isValidGaMeasurementId,
} from '@/lib/ga4'

// Sin `robots` en la raíz: la política de indexación la decide cada página.
// El layout `[locale]` declara `index, follow` y las rutas privadas (admin,
// pagos, auth…) la anulan con NOINDEX_ROBOTS. Un `noindex` aquí era una mina
// SEO: cualquier ruta servida fuera de `[locale]` habría salido noindexada.

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  let lang = 'es'
  try {
    const detected = await getLocale()
    if (detected === 'en' || detected === 'es') lang = detected
  } catch {
    lang = 'es'
  }

  const gaEnabled = isValidGaMeasurementId(GA4_MEASUREMENT_ID)

  return (
    <html lang={lang}>
      <head>
        {gaEnabled && (
          <>
            <script
              async
              src={`${GA4_SCRIPT_PATH}?id=${GA4_MEASUREMENT_ID}`}
            />
            <script
              id="ga4-init"
              dangerouslySetInnerHTML={{
                __html: buildGa4BootstrapScript(GA4_MEASUREMENT_ID),
              }}
            />
          </>
        )}
      </head>
      <body>{children}</body>
    </html>
  )
}
