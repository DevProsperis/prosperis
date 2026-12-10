import type { MetadataRoute } from 'next'
import { getSafeSiteUrl } from '../lib/siteUrl'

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
