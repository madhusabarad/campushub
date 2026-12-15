require('dotenv').config();

const mongoose = require('mongoose');
const MenuItem = require('../models/MenuItem');

const IMAGES = {
  samosa: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=600&q=80',
  dosa: 'https://images.unsplash.com/photo-1694849789325-914b71ab4075?auto=format&fit=crop&w=600&q=80',
  southIndian: 'https://images.unsplash.com/photo-1787024231387-edccb8c44700?auto=format&fit=crop&w=600&q=80',
  tea: 'https://images.unsplash.com/photo-1762708156343-26472227daeb?auto=format&fit=crop&w=600&q=80',
  coffee: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=600&q=80',
  coldCoffee: 'https://images.unsplash.com/photo-1765896728615-a79bbe0f0727?auto=format&fit=crop&w=600&q=80',
  orangeJuice: 'https://images.unsplash.com/photo-1621506289937-a8e4df240d0b?auto=format&fit=crop&w=600&q=80',
  fruitJuice: 'https://images.unsplash.com/photo-1546173159-315724a31696?auto=format&fit=crop&w=600&q=80',
  lemonJuice: 'https://images.unsplash.com/photo-1666181898487-c57bf1da263f?auto=format&fit=crop&w=600&q=80',
  milkshake: 'https://images.unsplash.com/photo-1686638745403-d21193f16b2f?auto=format&fit=crop&w=600&q=80',
  smoothie: 'https://images.unsplash.com/photo-1505252585461-04db1eb84625?auto=format&fit=crop&w=600&q=80',
  softDrink: 'https://images.unsplash.com/photo-1556881286-fc6915169721?auto=format&fit=crop&w=600&q=80',
  fries: 'https://images.unsplash.com/photo-1526230427044-d092040d48dc?auto=format&fit=crop&w=600&q=80',
  soup: 'https://images.unsplash.com/photo-1673021889619-0677506b56ac?auto=format&fit=crop&w=600&q=80',
  momos: 'https://images.unsplash.com/photo-1523905330026-b8bd1f5f320e?auto=format&fit=crop&w=600&q=80',
  paneer: 'https://images.unsplash.com/photo-1680991172715-4074203a40d3?auto=format&fit=crop&w=600&q=80',
  curry: 'https://images.unsplash.com/photo-1588644525273-f37b60d78512?auto=format&fit=crop&w=600&q=80',
  roti: 'https://images.unsplash.com/photo-1680359873724-8062c6806704?auto=format&fit=crop&w=600&q=80',
  biryani: 'https://images.unsplash.com/photo-1630409346824-4f0e7b080087?auto=format&fit=crop&w=600&q=80',
  friedRice: 'https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=600&q=80',
  noodles: 'https://images.unsplash.com/photo-1679279726940-be5ce80c632c?auto=format&fit=crop&w=600&q=80',
  burger: 'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=600&q=80',
  hotDog: 'https://images.unsplash.com/photo-1515875976234-9d59c3ef288d?auto=format&fit=crop&w=600&q=80',
  sandwich: 'https://images.unsplash.com/photo-1540713434306-58505cf1b6fc?auto=format&fit=crop&w=600&q=80',
  pastry: 'https://images.unsplash.com/photo-1606983340126-99ab4feaa64a?auto=format&fit=crop&w=600&q=80',
  donut: 'https://images.unsplash.com/photo-1651337265301-d1e628c4b2f4?auto=format&fit=crop&w=600&q=80',
  bakery: 'https://images.unsplash.com/photo-1556745750-68295fefafc5?auto=format&fit=crop&w=600&q=80',
  indianMeal: 'https://images.unsplash.com/photo-1742281258189-3b933879867a?auto=format&fit=crop&w=600&q=80',
};

const NAME_RULES = [
  // Soups & momos first so "Lemon Coriander Soup" matches soup, not lemon juice
  { keywords: ['soup'], url: IMAGES.soup },
  { keywords: ['momo', 'dumpling'], url: IMAGES.momos },

  // Beverages & drinks (check specific cold/iced/shake/smoothie before generic coffee/tea/juice)
  { keywords: ['cold coffee', 'frappe', 'iced coffee'], url: IMAGES.coldCoffee },
  { keywords: ['coffee', 'espresso', 'latte', 'cappuccino'], url: IMAGES.coffee },
  { keywords: ['tea', 'chai'], url: IMAGES.tea },
  { keywords: ['smoothie'], url: IMAGES.smoothie },
  { keywords: ['milkshake', 'shake'], url: IMAGES.milkshake },
  { keywords: ['lemon', 'lime', 'buttermilk', 'butter milk', 'lassi'], url: IMAGES.lemonJuice },
  { keywords: ['orange juice', 'mosambi', 'musambi'], url: IMAGES.orangeJuice },
  { keywords: ['juice'], url: IMAGES.fruitJuice },
  { keywords: ['water', 'soft drink', 'soda', 'cola', 'pepsi', 'sprite'], url: IMAGES.softDrink },

  // Bakery & fast food
  { keywords: ['pastry', 'cake', 'brownie'], url: IMAGES.pastry },
  { keywords: ['donut', 'doughnut', 'cupcake', 'muffin'], url: IMAGES.donut },
  { keywords: ['sandwich', 'sandvege'], url: IMAGES.sandwich },
  { keywords: ['hot dog', 'hotdog', 'roll'], url: IMAGES.hotDog },
  { keywords: ['burger'], url: IMAGES.burger },
  { keywords: ['puff', 'bun', 'croissant', 'lafda'], url: IMAGES.bakery },

  // South Indian & snacks
  { keywords: ['samosa', 'vada pav', 'bonda', 'bajji', 'pakora', 'girmit'], url: IMAGES.samosa },
  { keywords: ['dosa'], url: IMAGES.dosa },
  { keywords: ['idli', 'vada', 'pongal', 'avalakki', 'upma'], url: IMAGES.southIndian },

  // Fries, nuggets, papad
  { keywords: ['fries', 'peri peri', 'nugget', 'veg finger', 'shots', 'papad'], url: IMAGES.fries },

  // Mains: Biryani, Rice, Noodles, Roti, Paneer, Dal/Curry
  { keywords: ['biryani', 'biriyani', 'pulav', 'pulao'], url: IMAGES.biryani },
  { keywords: ['noodle', 'hakka', 'chow mein'], url: IMAGES.noodles },
  { keywords: ['fried rice', 'rice', 'khichadi', 'khichdi'], url: IMAGES.friedRice },
  { keywords: ['parotha', 'paratha', 'roti', 'naan', 'chapati', 'puri'], url: IMAGES.roti },
  { keywords: ['paneer', 'kaju', 'gobi', 'manchurian', 'chilli', '65', 'urvala'], url: IMAGES.paneer },
  { keywords: ['dal', 'masala', 'kadai', 'makhanwala', 'hyderabadi', 'kolhapuri', 'kurma', 'gravy', 'curry'], url: IMAGES.curry },
];

const CATEGORY_FALLBACKS = [
  { keywords: ['smoothie'], url: IMAGES.smoothie },
  { keywords: ['milkshake', 'milk shake'], url: IMAGES.milkshake },
  { keywords: ['juice'], url: IMAGES.orangeJuice },
  { keywords: ['beverage', 'drink', 'hot drink'], url: IMAGES.tea },
  { keywords: ['bakery', 'snack'], url: IMAGES.bakery },
  { keywords: ['soup'], url: IMAGES.soup },
  { keywords: ['momo'], url: IMAGES.momos },
  { keywords: ['fries', 'papad', 'nugget'], url: IMAGES.fries },
  { keywords: ['biriyani', 'biryani'], url: IMAGES.biryani },
  { keywords: ['noodle'], url: IMAGES.noodles },
  { keywords: ['rice'], url: IMAGES.friedRice },
  { keywords: ['roti', 'parotha', 'bread'], url: IMAGES.roti },
  { keywords: ['paneer', 'kaju', 'starter', 'gobi'], url: IMAGES.paneer },
  { keywords: ['dal', 'dish', 'curry', 'gravy', 'main course'], url: IMAGES.curry },
  { keywords: ['breakfast'], url: IMAGES.southIndian },
  { keywords: ['food'], url: IMAGES.indianMeal },
];

function matchesKeyword(text, keyword) {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}`, 'i').test(text);
}

function resolveMenuImage(name = '', category = '') {
  const normalizedName = String(name).toLowerCase().trim();
  const normalizedCategory = String(category).toLowerCase().trim();

  for (const rule of NAME_RULES) {
    if (rule.keywords.some((kw) => matchesKeyword(normalizedName, kw))) {
      return rule.url;
    }
  }

  for (const fallback of CATEGORY_FALLBACKS) {
    if (fallback.keywords.some((kw) => matchesKeyword(normalizedCategory, kw))) {
      return fallback.url;
    }
  }

  return IMAGES.indianMeal;
}

async function seedMenuImages({ force = false } = {}) {
  const items = await MenuItem.find({}).select('_id name category imageUrl').lean();

  let updatedCount = 0;
  let skippedExisting = 0;
  const missingImages = [];

  for (const item of items) {
    const existingUrl = typeof item.imageUrl === 'string' ? item.imageUrl.trim() : '';

    if (!force && existingUrl) {
      skippedExisting += 1;
      continue;
    }

    const matchedUrl = resolveMenuImage(item.name, item.category);

    if (!matchedUrl) {
      missingImages.push({
        id: String(item._id),
        name: item.name,
        category: item.category || '(none)',
      });
      continue;
    }

    if (existingUrl !== matchedUrl) {
      await MenuItem.updateOne(
        { _id: item._id },
        { $set: { imageUrl: matchedUrl } }
      );
      updatedCount += 1;
    }
  }

  // Verify after updates that no item is missing an imageUrl
  const remainingMissing = await MenuItem.find({
    $or: [
      { imageUrl: { $exists: false } },
      { imageUrl: null },
      { imageUrl: '' },
    ],
  })
    .select('_id name category')
    .lean();

  console.log('\n===== MENU IMAGE SEED SUMMARY =====');
  console.log(`Total menu items inspected: ${items.length}`);
  console.log(`Menu items updated: ${updatedCount}`);
  console.log(`Already had imageUrl (preserved): ${skippedExisting}`);

  const allMissing = [
    ...missingImages,
    ...remainingMissing
      .filter((r) => !missingImages.some((m) => m.id === String(r._id)))
      .map((r) => ({
        id: String(r._id),
        name: r.name,
        category: r.category || '(none)',
      })),
  ];

  if (allMissing.length === 0) {
    console.log('Items still without an image: 0');
  } else {
    console.log(`Items still without an image: ${allMissing.length}`);
    for (const item of allMissing) {
      console.log(` - ${item.name} [${item.category}] (${item.id})`);
    }
  }

  return {
    total: items.length,
    updated: updatedCount,
    skippedExisting,
    missing: allMissing,
  };
}

async function main() {
  const force = process.argv.includes('--force');

  try {
    if (!process.env.MONGO_URI) {
      throw new Error('MONGO_URI is missing from the root .env file');
    }

    await mongoose.connect(process.env.MONGO_URI, { family: 4 });
    console.log('Connected to MongoDB.');

    await seedMenuImages({ force });
  } catch (error) {
    console.error('Menu image seeding failed:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  IMAGES,
  resolveMenuImage,
  seedMenuImages,
};
