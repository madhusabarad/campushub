const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT_DIR = path.resolve(__dirname, '..');
const SEED_MENU_PATH = path.join(ROOT_DIR, 'seedMenu.js');
const AKSHAY_IMAGES_DIR = path.join(
  ROOT_DIR,
  'frontend',
  'public',
  'images',
  'menu',
  'akshay'
);
const AKSHAY_SHOP_NAME = 'Akshay Food Court';

/**
 * Converts a menu item name into a URL-safe lowercase hyphenated slug
 * matching frontend/public/images/menu/akshay/<slug>.jpg.
 */
function getMenuItemSlug(name = '') {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Parses the Akshay Food Court catalog entries from seedMenu.js in order.
 */
function loadExpectedAkshayItems(seedMenuPath = SEED_MENU_PATH) {
  const source = fs.readFileSync(seedMenuPath, 'utf8');
  const match = source.match(/const catalog = (\{[\s\S]*?\n\});/);

  if (!match) {
    throw new Error(`Could not find catalog definition in ${seedMenuPath}`);
  }

  const catalog = vm.runInNewContext(`(${match[1]})`);
  const akshayCategories = catalog[AKSHAY_SHOP_NAME];

  if (!akshayCategories || typeof akshayCategories !== 'object') {
    throw new Error(`Could not find "${AKSHAY_SHOP_NAME}" in catalog`);
  }

  const items = [];
  for (const [category, entries] of Object.entries(akshayCategories)) {
    for (const [name] of entries) {
      const slug = getMenuItemSlug(name);
      const filename = `${slug}.jpg`;
      items.push({
        category,
        name,
        slug,
        filename,
        relativePath: path.posix.join(
          'frontend/public/images/menu/akshay',
          filename
        ),
        absolutePath: path.join(AKSHAY_IMAGES_DIR, filename),
      });
    }
  }

  return items;
}

/**
 * Checks which expected Akshay Food Court image files exist vs are missing.
 */
function checkAkshayImages({
  seedMenuPath = SEED_MENU_PATH,
  imagesDir = AKSHAY_IMAGES_DIR,
} = {}) {
  const expected = loadExpectedAkshayItems(seedMenuPath).map((item) => {
    const filePath = path.join(imagesDir, item.filename);
    let exists = false;
    try {
      exists = fs.statSync(filePath).isFile();
    } catch {
      exists = false;
    }
    return {
      ...item,
      absolutePath: filePath,
      exists,
    };
  });

  const present = expected.filter((item) => item.exists);
  const missing = expected.filter((item) => !item.exists);

  return {
    total: expected.length,
    present,
    missing,
  };
}

function main() {
  const { total, present, missing } = checkAkshayImages();

  console.log(`Akshay Food Court image check: ${present.length}/${total} present, ${missing.length} missing.`);

  if (missing.length === 0) {
    console.log('All expected image files are present.');
    return;
  }

  console.log('\nMissing image files:');
  for (const item of missing) {
    console.log(`- ${item.relativePath} (${item.name} — ${item.category})`);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  getMenuItemSlug,
  loadExpectedAkshayItems,
  checkAkshayImages,
};
