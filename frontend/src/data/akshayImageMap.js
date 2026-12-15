import {
  AKSHAY_FOOD_COURT_SHOP_NAME,
  AKSHAY_MENU_IMAGE_BASE_PATH,
  getAkshayMenuImage,
  isAkshayFoodCourtShop,
} from '../utils/menuImage.js'

export {
  AKSHAY_FOOD_COURT_SHOP_NAME,
  AKSHAY_MENU_IMAGE_BASE_PATH,
  getAkshayMenuImage,
  isAkshayFoodCourtShop,
}

const RESERVED_KEYS = new Set([
  '__esModule',
  'default',
  'then',
  'toJSON',
  'valueOf',
  'toString',
])

/**
 * Dynamic lookup map for Akshay Food Court menu items.
 * Automatically resolves any item name to /images/menu/akshay/<slug>.jpg
 * using the shared slug rule without listing items one by one.
 */
const akshayImageMap = new Proxy(
  {},
  {
    get(_target, prop) {
      if (typeof prop !== 'string' || RESERVED_KEYS.has(prop)) {
        return undefined
      }
      return getAkshayMenuImage(prop)
    },
  },
)

export default akshayImageMap
