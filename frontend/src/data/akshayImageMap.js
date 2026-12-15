export const AKSHAY_FOOD_COURT_SHOP_NAME = 'Akshay Food Court'

/**
 * Maps exact Akshay Food Court item names (from seedMenu.js) to their
 * generated static image paths under /images/menu/akshay/<slug>.jpg.
 * Entries are added as each category batch is generated and verified.
 */
const akshayImageMap = {
  'Classic Fries': '/images/menu/akshay/classic-fries.jpg',
  'Masala Fries': '/images/menu/akshay/masala-fries.jpg',
  'Peri Peri': '/images/menu/akshay/peri-peri.jpg',
  'Veg Momos': '/images/menu/akshay/veg-momos.jpg',
  'Cheese Corn Momos': '/images/menu/akshay/cheese-corn-momos.jpg',
  'Garlic Noodles': '/images/menu/akshay/garlic-noodles.jpg',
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
