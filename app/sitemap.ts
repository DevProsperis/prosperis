import type { MetadataRoute } from 'next'

const rawSiteUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://prosperis.vercel.app').trim()
const siteUrl =
  rawSiteUrl.startsWith('http://') || rawSiteUrl.startsWith('https://')
    ? rawSiteUrl.replace(/\/+$/, '')
    : `https://${rawSiteUrl.replace(/\/+$/, '')}`

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: siteUrl,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 1,
    },
  ]
}
