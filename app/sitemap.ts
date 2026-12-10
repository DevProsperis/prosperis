import type { MetadataRoute } from 'next'
import { getSafeSiteUrl } from '../lib/siteUrl'

export const dynamic = 'force-dynamic'

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = getSafeSiteUrl()
  return [
    {
      url: siteUrl,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 1,
    },
  ]
}
