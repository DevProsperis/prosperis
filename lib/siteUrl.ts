export function getSafeSiteUrl(): string {
  try {
    const raw = (process.env.NEXT_PUBLIC_SITE_URL || 'https://prosperis.vercel.app')
      .replace(/['"]/g, '')
      .trim()
    if (!raw) return 'https://prosperis.vercel.app'
    const withProtocol =
      raw.startsWith('http://') || raw.startsWith('https://')
        ? raw
        : `https://${raw}`
    return new URL(withProtocol).origin
  } catch {
    return 'https://prosperis.vercel.app'
  }
}
