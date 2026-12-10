import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://prosperis.vercel.app'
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
