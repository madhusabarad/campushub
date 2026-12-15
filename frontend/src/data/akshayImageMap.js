export const AKSHAY_FOOD_COURT_SHOP_NAME = 'Akshay Food Court'

/**
 * Maps exact Akshay Food Court item names (from seedMenu.js) to their
 * generated static image paths under /images/menu/akshay/<slug>.jpg.
 * Entries are added as each category batch is generated and verified.
 */
const akshayImageMap = {
}

export function isAkshayFoodCourtShop(shopName = '') {
  return (
    typeof shopName === 'string' &&
    shopName.trim().toLowerCase() === AKSHAY_FOOD_COURT_SHOP_NAME.toLowerCase()
  )
}

export function getAkshayMenuImage(name = '') {
  if (typeof name !== 'string') return ''
  const trimmed = name.trim()
  if (!trimmed) return ''
  return akshayImageMap[trimmed] || ''
}

export default akshayImageMap
