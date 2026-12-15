const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const MenuItem = require('../models/MenuItem');
const Shop = require('../models/Shop');
const Cart = require('../models/Cart');
const menuController = require('../controllers/menuController');
const cartController = require('../controllers/cartController');
const {
  IMAGES,
  resolveMenuImage,
  seedMenuImages,
} = require('../scripts/seedMenuImages');

const createMockRes = () => {
  const res = {
    statusCode: null,
    jsonData: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.jsonData = data;
      return this;
    },
  };
  return res;
};

test('MenuItem Schema - imageUrl field configuration', () => {
  const imagePath = MenuItem.schema.path('imageUrl');
  assert.ok(imagePath, 'imageUrl path should exist on MenuItem schema');
  assert.equal(imagePath.instance, 'String');
  assert.equal(imagePath.defaultValue, '');
  assert.equal(imagePath.options.trim, true);
});

test('menuController - createMenuItem and updateMenuItem accept imageUrl', async (t) => {
  const origShopFindOne = Shop.findOne;
  const origMenuCreate = MenuItem.create;
  const origMenuFindOneAndUpdate = MenuItem.findOneAndUpdate;
  const origMenuFind = MenuItem.find;

  t.after(() => {
    Shop.findOne = origShopFindOne;
    MenuItem.create = origMenuCreate;
    MenuItem.findOneAndUpdate = origMenuFindOneAndUpdate;
    MenuItem.find = origMenuFind;
  });

  const shopId = new mongoose.Types.ObjectId();
  const userId = new mongoose.Types.ObjectId();

  Shop.findOne = async () => ({ _id: shopId, name: 'Campus Canteen' });

  await t.test('createMenuItem rejects non-string imageUrl with 400', async () => {
    const req = {
      user: { id: userId },
      body: { name: 'Samosa', price: 20, imageUrl: 12345 },
    };
    const res = createMockRes();
    await menuController.createMenuItem(req, res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.jsonData.success, false);
  });

  await t.test('createMenuItem saves trimmed imageUrl', async () => {
    let createdPayload = null;
    MenuItem.create = async (payload) => {
      createdPayload = payload;
      return { _id: new mongoose.Types.ObjectId(), ...payload };
    };

    const req = {
      user: { id: userId },
      body: {
        name: 'Samosa',
        price: 20,
        category: 'Snacks',
        imageUrl: '  https://images.unsplash.com/photo-1601050690597-df0568f70950  ',
      },
    };
    const res = createMockRes();
    await menuController.createMenuItem(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(
      createdPayload.imageUrl,
      'https://images.unsplash.com/photo-1601050690597-df0568f70950'
    );
    assert.equal(
      res.jsonData.data.imageUrl,
      'https://images.unsplash.com/photo-1601050690597-df0568f70950'
    );
  });

  await t.test('updateMenuItem accepts imageUrl alone and rejects non-string', async () => {
    const badReq = {
      user: { id: userId },
      params: { itemId: new mongoose.Types.ObjectId().toString() },
      body: { imageUrl: { url: 'invalid' } },
    };
    const badRes = createMockRes();
    await menuController.updateMenuItem(badReq, badRes);
    assert.equal(badRes.statusCode, 400);

    let capturedUpdate = null;
    MenuItem.findOneAndUpdate = async (_filter, update) => {
      capturedUpdate = update;
      return {
        _id: badReq.params.itemId,
        name: 'Tea',
        price: 10,
        imageUrl: update.$set.imageUrl,
      };
    };

    const req = {
      user: { id: userId },
      params: { itemId: badReq.params.itemId },
      body: { imageUrl: ' https://images.unsplash.com/photo-1762708156343-26472227daeb ' },
    };
    const res = createMockRes();
    await menuController.updateMenuItem(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(
      capturedUpdate.$set.imageUrl,
      'https://images.unsplash.com/photo-1762708156343-26472227daeb'
    );
    assert.equal(
      res.jsonData.data.imageUrl,
      'https://images.unsplash.com/photo-1762708156343-26472227daeb'
    );
  });

  await t.test('getMenuItems returns items including imageUrl', async () => {
    const sampleItems = [
      { _id: new mongoose.Types.ObjectId(), name: 'Samosa', price: 20, imageUrl: IMAGES.samosa },
    ];
    MenuItem.find = () => ({
      sort: async () => sampleItems,
    });

    const req = { user: { id: userId } };
    const res = createMockRes();
    await menuController.getMenuItems(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.jsonData.data[0].imageUrl, IMAGES.samosa);
  });
});

test('cartController - getCart selects imageUrl on populated menuItemId', async (t) => {
  const origCartFindOne = Cart.findOne;
  t.after(() => {
    Cart.findOne = origCartFindOne;
  });

  let populateOpts = null;
  Cart.findOne = () => ({
    populate: async (opts) => {
      populateOpts = opts;
      return { items: [], totalAmount: 0 };
    },
  });

  const req = { user: { id: new mongoose.Types.ObjectId() } };
  const res = createMockRes();
  await cartController.getCart(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(populateOpts.path, 'items.menuItemId');
  assert.ok(populateOpts.select.includes('imageUrl'));
});

test('seedMenuImages - resolves item names and updates idempotently', async (t) => {
  assert.equal(resolveMenuImage('Samosa', 'Food'), IMAGES.samosa);
  assert.equal(resolveMenuImage('Tea', 'Beverages'), IMAGES.tea);
  assert.equal(resolveMenuImage('Lemon Coriander Soup', 'Soup'), IMAGES.soup);
  assert.equal(resolveMenuImage('Paneer Spicy Finger', 'Paneer Starters'), IMAGES.paneer);
  assert.equal(resolveMenuImage('Unusual Special', 'Juice'), IMAGES.orangeJuice);
  assert.equal(resolveMenuImage('Completely Unknown', 'Misc'), IMAGES.indianMeal);

  const origFind = MenuItem.find;
  const origUpdateOne = MenuItem.updateOne;
  t.after(() => {
    MenuItem.find = origFind;
    MenuItem.updateOne = origUpdateOne;
  });

  const docs = [
    { _id: '1', name: 'Samosa', category: 'Food', price: 20, imageUrl: '' },
    { _id: '2', name: 'Tea', category: 'Beverages', price: 10, imageUrl: 'https://custom.example/tea.jpg' },
    { _id: '3', name: 'Masala Dosa', category: 'Food', price: 55, imageUrl: '' },
  ];

  const updates = [];
  MenuItem.find = (query) => {
    if (query && query.$or) {
      return {
        select: () => ({
          lean: async () => docs.filter((d) => !d.imageUrl),
        }),
      };
    }
    return {
      select: () => ({
        lean: async () => docs,
      }),
    };
  };

  MenuItem.updateOne = async ({ _id }, update) => {
    updates.push({ _id, update });
    const target = docs.find((d) => d._id === _id);
    if (target && update.$set && Object.prototype.hasOwnProperty.call(update.$set, 'imageUrl')) {
      target.imageUrl = update.$set.imageUrl;
    }
    return { modifiedCount: 1 };
  };

  const firstRun = await seedMenuImages();
  assert.equal(firstRun.updated, 2);
  assert.equal(firstRun.skippedExisting, 1);
  assert.equal(firstRun.missing.length, 0);
  assert.equal(docs[0].imageUrl, IMAGES.samosa);
  assert.equal(docs[1].imageUrl, 'https://custom.example/tea.jpg');
  assert.equal(docs[2].imageUrl, IMAGES.dosa);
  assert.deepEqual(Object.keys(updates[0].update.$set), ['imageUrl']);

  // Second run should be safe and update 0 items
  const secondRun = await seedMenuImages();
  assert.equal(secondRun.updated, 0);
  assert.equal(secondRun.skippedExisting, 3);
  assert.equal(secondRun.missing.length, 0);
});
