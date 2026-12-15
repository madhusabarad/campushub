export const DEFAULT_MENU_IMAGE = '/menu-placeholder.svg'

const GENERIC_ALT_LABELS = new Set(['menu item', 'menu item preview'])

/**
 * Converts a menu item name into a URL-safe lowercase hyphenated slug
 * matching files in /public/images/menu/<slug>.jpg.
 */
export function getMenuItemSlug(name = '') {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * Returns ordered image candidates before the SVG placeholder fallback:
 * 1. Explicit item imageUrl (if non-empty)
 * 2. Local static dish image (/images/menu/<slug>.jpg)
 */
export function getMenuImageCandidates({ src = '', name = '', alt = '' } = {}) {
  const cleanSrc = typeof src === 'string' ? src.trim() : ''
  const explicitName = typeof name === 'string' ? name.trim() : ''
  const fallbackAlt = typeof alt === 'string' ? alt.trim() : ''

  const resolvedName =
    explicitName ||
    (fallbackAlt && !GENERIC_ALT_LABELS.has(fallbackAlt.toLowerCase())
      ? fallbackAlt
      : '')

  const slug = getMenuItemSlug(resolvedName)
  const localSlugSrc = slug ? `/images/menu/${slug}.jpg` : ''

  const candidates = []
  if (cleanSrc) {
    candidates.push(cleanSrc)
  }
  if (localSlugSrc && localSlugSrc !== cleanSrc) {
    candidates.push(localSlugSrc)
  }

  return {
    cleanSrc,
    localSlugSrc,
    slug,
    candidates,
  }
}
