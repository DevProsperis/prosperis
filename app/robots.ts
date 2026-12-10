import type { MetadataRoute } from 'next'
import { getSafeSiteUrl } from '../lib/siteUrl'

export const dynamic = 'force-dynamic'

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSafeSiteUrl()
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin/', '/api/', '/import/', '/simulations/', '/account/'],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  }
}
