const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'frontend', 'public');

async function loadImageModules() {
  const mapUrl = pathToFileURL(
    path.join(ROOT, 'frontend', 'src', 'data', 'canteenBakeryImageMap.js'),
  ).href;
  const utilUrl = pathToFileURL(
    path.join(ROOT, 'frontend', 'src', 'utils', 'menuImage.js'),
  ).href;

  const mapMod = await import(mapUrl);
  const utilMod = await import(utilUrl);
  return { ...mapMod, ...utilMod };
}

test('canteenBakeryImageMap has exact 35 Canteen + 17 Bakery mappings and all WebP files exist', async () => {
  const {
    CANTEEN_IMAGE_MAP,
    BAKERY_IMAGE_MAP,
    CAMPUS_CANTEEN_SHOP_NAME,
    CAMPUS_BAKERY_SHOP_NAME,
    getCanteenBakeryMenuImage,
  } = await loadImageModules();

  const canteenEntries = Object.entries(CANTEEN_IMAGE_MAP);
  const bakeryEntries = Object.entries(BAKERY_IMAGE_MAP);

  assert.equal(canteenEntries.length, 35);
  assert.equal(bakeryEntries.length, 17);
  assert.equal(canteenEntries.length + bakeryEntries.length, 52);

  for (const [name, relUrl] of canteenEntries) {
    assert.ok(
      relUrl.startsWith('/images/menu/canteen/') && relUrl.endsWith('.webp'),
      `Invalid canteen image path for ${name}: ${relUrl}`,
    );
    const fullPath = path.join(PUBLIC_DIR, relUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(fullPath), `Missing canteen asset: ${fullPath}`);
    const stat = fs.statSync(fullPath);
    assert.ok(stat.size > 0 && stat.size < 102400, `Unexpected size for ${relUrl}: ${stat.size}`);
    assert.equal(getCanteenBakeryMenuImage(name, CAMPUS_CANTEEN_SHOP_NAME), relUrl);
  }

  for (const [name, relUrl] of bakeryEntries) {
    assert.ok(
      relUrl.startsWith('/images/menu/bakery/') && relUrl.endsWith('.webp'),
      `Invalid bakery image path for ${name}: ${relUrl}`,
    );
    const fullPath = path.join(PUBLIC_DIR, relUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(fullPath), `Missing bakery asset: ${fullPath}`);
    const stat = fs.statSync(fullPath);
    assert.ok(stat.size > 0 && stat.size < 102400, `Unexpected size for ${relUrl}: ${stat.size}`);
    assert.equal(getCanteenBakeryMenuImage(name, CAMPUS_BAKERY_SHOP_NAME), relUrl);
  }

  // Verify no orphan WebP files exist in either directory
  const canteenFiles = fs
    .readdirSync(path.join(PUBLIC_DIR, 'images', 'menu', 'canteen'))
    .filter((f) => f.endsWith('.webp'));
  const bakeryFiles = fs
    .readdirSync(path.join(PUBLIC_DIR, 'images', 'menu', 'bakery'))
    .filter((f) => f.endsWith('.webp'));

  assert.equal(canteenFiles.length, 35);
  assert.equal(bakeryFiles.length, 17);
});

test('required special filenames and outlet isolation resolve accurately', async () => {
  const { getCanteenBakeryMenuImage } = await loadImageModules();

  assert.equal(
    getCanteenBakeryMenuImage('Butter Milk', 'Campus Canteen'),
    '/images/menu/canteen/butter-milk.webp',
  );
  assert.equal(
    getCanteenBakeryMenuImage('Water Melon', 'Campus Canteen'),
    '/images/menu/canteen/water-melon.webp',
  );
  assert.equal(
    getCanteenBakeryMenuImage('K.T.', 'Campus Canteen'),
    '/images/menu/canteen/kt.webp',
  );
  assert.equal(
    getCanteenBakeryMenuImage('Cheese Sandvege (after 2:30)', 'Campus Bakery'),
    '/images/menu/bakery/cheese-sandvege.webp',
  );
  assert.equal(
    getCanteenBakeryMenuImage('Sandvege (after 2:30)', 'Campus Bakery'),
    '/images/menu/bakery/sandvege.webp',
  );

  // Outlet isolation: Canteen vs Bakery vs Akshay Food Court
  assert.equal(
    getCanteenBakeryMenuImage('Samosa (1)', 'Campus Canteen'),
    '/images/menu/canteen/samosa.webp',
  );
  assert.equal(
    getCanteenBakeryMenuImage('Samosa', 'Campus Bakery'),
    '/images/menu/bakery/samosa.webp',
  );
  assert.equal(getCanteenBakeryMenuImage('Samosa', 'Campus Canteen'), '');
  assert.equal(getCanteenBakeryMenuImage('Classic Fries', 'Akshay Food Court'), '');
});

test('menuImage candidate resolution and placeholder fallback work correctly', async () => {
  const { DEFAULT_MENU_IMAGE, getMenuImageCandidates } = await loadImageModules();

  assert.equal(DEFAULT_MENU_IMAGE, '/menu-placeholder.svg');
  assert.ok(
    fs.existsSync(path.join(PUBLIC_DIR, 'menu-placeholder.svg')),
    'Placeholder SVG must exist in frontend/public/menu-placeholder.svg',
  );

  // Explicit DB imageUrl takes precedence, followed by outlet-specific WebP
  const withExplicit = getMenuImageCandidates({
    src: 'https://example.com/custom.webp',
    name: 'Masala Dosa',
    shopName: 'Campus Canteen',
  });
  assert.equal(withExplicit.candidates[0], 'https://example.com/custom.webp');
  assert.equal(withExplicit.candidates[1], '/images/menu/canteen/masala-dosa.webp');

  // Empty src resolves directly to outlet-specific WebP first
  const withoutExplicit = getMenuImageCandidates({
    src: '',
    name: 'Chocolate Brownie',
    shopName: 'Campus Bakery',
  });
  assert.equal(withoutExplicit.candidates[0], '/images/menu/bakery/chocolate-brownie.webp');

  // Unmapped / missing item produces no outletStaticSrc and falls back cleanly
  const unmapped = getMenuImageCandidates({
    src: '',
    name: '',
    alt: 'Menu item',
    shopName: 'Campus Canteen',
  });
  assert.equal(unmapped.outletStaticSrc, '');
  assert.deepEqual(unmapped.candidates, []);
});
