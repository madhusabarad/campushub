import { getCanteenBakeryMenuImage } from '../data/canteenBakeryImageMap.js'

export const DEFAULT_MENU_IMAGE = '/menu-placeholder.svg'
export const AKSHAY_FOOD_COURT_SHOP_NAME = 'Akshay Food Court'
export const AKSHAY_MENU_IMAGE_BASE_PATH = '/images/menu/akshay'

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
 * Returns true when the given shop name refers to Akshay Food Court.
 */
export function isAkshayFoodCourtShop(shopName = '') {
  return (
    typeof shopName === 'string' &&
    shopName.trim().toLowerCase() === AKSHAY_FOOD_COURT_SHOP_NAME.toLowerCase()
  )
}

/**
 * Automatically maps any Akshay Food Court item name to
 * /images/menu/akshay/<slug>.jpg using the shared slug rule.
 */
export function getAkshayMenuImage(name = '') {
  if (typeof name !== 'string') return ''
  const slug = getMenuItemSlug(name)
  return slug ? `${AKSHAY_MENU_IMAGE_BASE_PATH}/${slug}.jpg` : ''
}

/**
 * Returns ordered image candidates before the SVG placeholder fallback:
 * - For Akshay Food Court: local static dish image (/images/menu/akshay/<slug>.jpg),
 *   falling back to DEFAULT_MENU_IMAGE when the file is missing.
 * - For Campus Canteen / Campus Bakery / other shops:
 *   1. Explicit item imageUrl (if non-empty)
 *   2. Outlet-specific static dish image (Campus Canteen / Campus Bakery WebP)
 *   3. Local static dish image (/images/menu/<slug>.jpg)
 */
export function getMenuImageCandidates({
  src = '',
  name = '',
  alt = '',
  shopName = '',
} = {}) {
  const cleanSrc = typeof src === 'string' ? src.trim() : ''
  const explicitName = typeof name === 'string' ? name.trim() : ''
  const fallbackAlt = typeof alt === 'string' ? alt.trim() : ''

  const resolvedName =
    explicitName ||
    (fallbackAlt && !GENERIC_ALT_LABELS.has(fallbackAlt.toLowerCase())
      ? fallbackAlt
      : '')

  const slug = getMenuItemSlug(resolvedName)
  const isAkshay = isAkshayFoodCourtShop(shopName)
  const outletStaticSrc = isAkshay
    ? ''
    : getCanteenBakeryMenuImage(resolvedName, shopName)
  const localSlugSrc = slug
    ? isAkshay
      ? `${AKSHAY_MENU_IMAGE_BASE_PATH}/${slug}.jpg`
      : `/images/menu/${slug}.jpg`
    : ''

  const candidates = []
  if (isAkshay) {
    if (localSlugSrc) {
      candidates.push(localSlugSrc)
    }
  } else {
    if (cleanSrc) {
      candidates.push(cleanSrc)
    }
    if (outletStaticSrc && !candidates.includes(outletStaticSrc)) {
      candidates.push(outletStaticSrc)
    }
    if (localSlugSrc && !candidates.includes(localSlugSrc)) {
      candidates.push(localSlugSrc)
    }
  }

  return {
    cleanSrc,
    outletStaticSrc,
    localSlugSrc,
    slug,
    candidates,
  }
}
