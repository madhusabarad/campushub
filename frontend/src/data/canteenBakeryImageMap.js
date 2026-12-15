export const CAMPUS_CANTEEN_SHOP_NAME = 'Campus Canteen'
export const CAMPUS_BAKERY_SHOP_NAME = 'Campus Bakery'

export const CANTEEN_IMAGE_MAP = {
  Avalakki: '/images/menu/canteen/avalakki.webp',
  'Bajji (4)': '/images/menu/canteen/bajji.webp',
  Bonda: '/images/menu/canteen/bonda.webp',
  'Buns (1)': '/images/menu/canteen/buns.webp',
  'Fried Rice': '/images/menu/canteen/fried-rice.webp',
  Girmit: '/images/menu/canteen/girmit.webp',
  'Idli (2)': '/images/menu/canteen/idli.webp',
  'Masala Dosa': '/images/menu/canteen/masala-dosa.webp',
  Noodles: '/images/menu/canteen/noodles.webp',
  'Open Dosa': '/images/menu/canteen/open-dosa.webp',
  Pulav: '/images/menu/canteen/pulav.webp',
  'Puri Kurma (2)': '/images/menu/canteen/puri-kurma.webp',
  'Samosa (1)': '/images/menu/canteen/samosa.webp',
  'Set Dosa': '/images/menu/canteen/set-dosa.webp',
  'Vada (1)': '/images/menu/canteen/vada.webp',
  'Vada Pav': '/images/menu/canteen/vada-pav.webp',
  Pongal: '/images/menu/canteen/pongal.webp',
  Coffee: '/images/menu/canteen/coffee.webp',
  'K.T.': '/images/menu/canteen/kt.webp',
  Tea: '/images/menu/canteen/tea.webp',
  'Butter Milk': '/images/menu/canteen/butter-milk.webp',
  Lemon: '/images/menu/canteen/lemon.webp',
  'Lemon Soda': '/images/menu/canteen/lemon-soda.webp',
  'Mango Juice': '/images/menu/canteen/mango-juice.webp',
  Musambi: '/images/menu/canteen/musambi.webp',
  Orange: '/images/menu/canteen/orange.webp',
  Pineapple: '/images/menu/canteen/pineapple.webp',
  'Water Melon': '/images/menu/canteen/water-melon.webp',
  Badam: '/images/menu/canteen/badam.webp',
  Banana: '/images/menu/canteen/banana.webp',
  Chikku: '/images/menu/canteen/chikku.webp',
  'Chocolate Milkshake': '/images/menu/canteen/chocolate-milkshake.webp',
  'Cold Coffee': '/images/menu/canteen/cold-coffee.webp',
  Rose: '/images/menu/canteen/rose.webp',
  Strawberry: '/images/menu/canteen/strawberry.webp',
}

export const BAKERY_IMAGE_MAP = {
  Burger: '/images/menu/bakery/burger.webp',
  'Cheese Burger': '/images/menu/bakery/cheese-burger.webp',
  'Cheese Hot Dog': '/images/menu/bakery/cheese-hot-dog.webp',
  'Cheese Lafda': '/images/menu/bakery/cheese-lafda.webp',
  'Cheese Roll': '/images/menu/bakery/cheese-roll.webp',
  'Cheese Sandvege (after 2:30)': '/images/menu/bakery/cheese-sandvege.webp',
  'Chocolate Brownie': '/images/menu/bakery/chocolate-brownie.webp',
  'Chocolate Cake': '/images/menu/bakery/chocolate-cake.webp',
  'Chocolate Donut': '/images/menu/bakery/chocolate-donut.webp',
  'Cold Pastry': '/images/menu/bakery/cold-pastry.webp',
  Cupcake: '/images/menu/bakery/cupcake.webp',
  'Hot Dog': '/images/menu/bakery/hot-dog.webp',
  Lafda: '/images/menu/bakery/lafda.webp',
  'Puff Lafda': '/images/menu/bakery/puff-lafda.webp',
  Samosa: '/images/menu/bakery/samosa.webp',
  'Sandvege (after 2:30)': '/images/menu/bakery/sandvege.webp',
  'Veg Puff': '/images/menu/bakery/veg-puff.webp',
}

function normalizeShopName(shopName = '') {
  return typeof shopName === 'string' ? shopName.trim().toLowerCase() : ''
}

export function isCampusCanteenShop(shopName = '') {
  return normalizeShopName(shopName) === CAMPUS_CANTEEN_SHOP_NAME.toLowerCase()
}

export function isCampusBakeryShop(shopName = '') {
  return normalizeShopName(shopName) === CAMPUS_BAKERY_SHOP_NAME.toLowerCase()
}

/**
 * Resolves an outlet-specific static WebP menu image for Campus Canteen or
 * Campus Bakery. Returns empty string for other outlets or unmapped items.
 */
export function getCanteenBakeryMenuImage(name = '', shopName = '') {
  if (typeof name !== 'string') return ''
  const trimmedName = name.trim()
  if (!trimmedName) return ''

  if (isCampusCanteenShop(shopName)) {
    return CANTEEN_IMAGE_MAP[trimmedName] || ''
  }

  if (isCampusBakeryShop(shopName)) {
    return BAKERY_IMAGE_MAP[trimmedName] || ''
  }

  return ''
}
