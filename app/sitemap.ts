import type { MetadataRoute } from 'next'
import { getSafeSiteUrl } from '../lib/siteUrl'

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
