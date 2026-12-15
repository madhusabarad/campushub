const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Order = require('../models/Order');
const Cart = require('../models/Cart');
const Shop = require('../models/Shop');
const MenuItem = require('../models/MenuItem');
const User = require('../models/User');
const orderController = require('../controllers/orderController');
const adminController = require('../controllers/adminController');

function createRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('Checkout Confirmation & Premature Order Prevention', () => {
  const originals = [];

  function stub(obj, key, fn) {
    originals.push([obj, key, obj[key]]);
    obj[key] = fn;
  }

  afterEach(() => {
    while (originals.length > 0) {
      const [obj, key, orig] = originals.pop();
      obj[key] = orig;
    }
  });

  it('Order schema supports pending_checkout while defaulting to placed', () => {
    const statusPath = Order.schema.path('status');
    assert.ok(statusPath.enumValues.includes('pending_checkout'));
    assert.equal(statusPath.defaultValue, 'placed');
  });

  it('createOrder with checkoutPending: true creates pending_checkout and preserves cart', async () => {
    const userId = new mongoose.Types.ObjectId();
    const shopId = new mongoose.Types.ObjectId();
    const itemId = new mongoose.Types.ObjectId();
    let cartSaved = false;

    stub(Cart, 'findOne', async () => ({
      userId,
      items: [{ menuItemId: itemId, quantity: 2 }],
      totalAmount: 90,
      save: async () => {
        cartSaved = true;
      },
    }));
    stub(MenuItem, 'find', async () => [
      { _id: itemId, shopId, name: 'Masala Dosa', price: 45, isAvailable: true },
    ]);
    stub(Shop, 'findById', async () => ({ _id: shopId, isOpen: true }));
    stub(Order, 'deleteMany', async () => ({ deletedCount: 0 }));
    stub(Order, 'findOne', async () => null);
    stub(Order, 'create', async (doc) => ({ _id: new mongoose.Types.ObjectId(), ...doc }));

    const req = { user: { id: userId.toString(), role: 'student' }, body: { checkoutPending: true } };
    const res = createRes();

    await orderController.createOrder(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.status, 'pending_checkout');
    assert.equal(cartSaved, false, 'Cart must remain intact during pending_checkout');
  });

  it('createOrder with checkoutPending: true reuses existing pending_checkout order (no duplicates)', async () => {
    const userId = new mongoose.Types.ObjectId();
    const shopId = new mongoose.Types.ObjectId();
    const itemId = new mongoose.Types.ObjectId();
    const existingId = new mongoose.Types.ObjectId();
    let createdCount = 0;

    const existingOrder = {
      _id: existingId,
      userId,
      shopId,
      status: 'pending_checkout',
      items: [],
      totalAmount: 0,
      save: async () => existingOrder,
    };

    stub(Cart, 'findOne', async () => ({
      userId,
      items: [{ menuItemId: itemId, quantity: 1 }],
      totalAmount: 30,
    }));
    stub(MenuItem, 'find', async () => [
      { _id: itemId, shopId, name: 'Idli', price: 30, isAvailable: true },
    ]);
    stub(Shop, 'findById', async () => ({ _id: shopId, isOpen: true }));
    stub(Order, 'deleteMany', async () => ({ deletedCount: 0 }));
    stub(Order, 'findOne', async () => existingOrder);
    stub(Order, 'create', async () => {
      createdCount += 1;
      return {};
    });

    const req = { user: { id: userId.toString(), role: 'student' }, body: { checkoutPending: true } };
    const res = createRes();

    await orderController.createOrder(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(createdCount, 0);
    assert.equal(res.body.data._id, existingId);
    assert.equal(res.body.data.totalAmount, 30);
  });

  it('confirmCounterOrder transitions pending_checkout -> placed, clears cart, and is idempotent', async () => {
    const userId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();
    let cartCleared = false;

    const orderDoc = {
      _id: orderId,
      userId,
      status: 'pending_checkout',
      paymentMethod: 'counter',
      paymentStatus: 'unpaid',
      statusHistory: [],
      save: async () => orderDoc,
    };

    stub(Order, 'findById', async () => orderDoc);
    stub(Cart, 'updateOne', async (_q, update) => {
      if (update?.$set?.items?.length === 0) cartCleared = true;
      return { modifiedCount: 1 };
    });

    const req = { user: { id: userId.toString(), role: 'student' }, params: { id: orderId.toString() } };
    const res1 = createRes();
    await orderController.confirmCounterOrder(req, res1);

    assert.equal(res1.statusCode, 200);
    assert.equal(orderDoc.status, 'placed');
    assert.equal(orderDoc.paymentMethod, 'counter');
    assert.equal(cartCleared, true);

    // Duplicate click is idempotent
    const res2 = createRes();
    await orderController.confirmCounterOrder(req, res2);
    assert.equal(res2.statusCode, 200);
    assert.equal(res2.body.message, 'Order already confirmed.');
  });

  it('confirmCounterOrder enforces ownership and blocks non-students', async () => {
    const ownerId = new mongoose.Types.ObjectId();
    const otherId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();

    stub(Order, 'findById', async () => ({
      _id: orderId,
      userId: ownerId,
      status: 'pending_checkout',
    }));

    const resRole = createRes();
    await orderController.confirmCounterOrder(
      { user: { id: ownerId.toString(), role: 'shopkeeper' }, params: { id: orderId.toString() } },
      resRole
    );
    assert.equal(resRole.statusCode, 403);

    const resOwner = createRes();
    await orderController.confirmCounterOrder(
      { user: { id: otherId.toString(), role: 'student' }, params: { id: orderId.toString() } },
      resOwner
    );
    assert.equal(resOwner.statusCode, 403);
  });

  it('submitPaymentProof promotes pending_checkout -> placed and clears cart', async () => {
    const userId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();
    let cartCleared = false;

    const orderDoc = {
      _id: orderId,
      userId,
      status: 'pending_checkout',
      statusHistory: [],
      save: async () => orderDoc,
    };

    stub(Order, 'findById', async () => orderDoc);
    stub(Order, 'findOne', async () => null);
    stub(Cart, 'updateOne', async () => {
      cartCleared = true;
      return { modifiedCount: 1 };
    });

    const req = {
      user: { id: userId.toString(), role: 'student' },
      params: { id: orderId.toString() },
      body: { utr: '123456789012' },
      file: { filename: 'proof.png', path: null },
    };
    const res = createRes();

    await orderController.submitPaymentProof(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(orderDoc.status, 'placed');
    assert.equal(orderDoc.paymentMethod, 'upi');
    assert.equal(orderDoc.paymentStatus, 'pending_verification');
    assert.equal(cartCleared, true);
  });

  it('updateOrderStatus blocks preparing for unverified UPI orders and allows once paid', async () => {
    const shopkeeperId = new mongoose.Types.ObjectId();
    const shopId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();

    const order = {
      _id: orderId,
      shopId,
      userId: new mongoose.Types.ObjectId(),
      status: 'placed',
      paymentMethod: 'upi',
      paymentStatus: 'pending_verification',
    };

    stub(Order, 'findById', async () => order);
    stub(Shop, 'findById', async () => ({ _id: shopId, shopkeeperId }));

    const req = {
      user: { id: shopkeeperId.toString(), role: 'shopkeeper' },
      params: { id: orderId.toString() },
      body: { status: 'preparing' },
      app: { get: () => null },
    };

    const resBlocked = createRes();
    await orderController.updateOrderStatus(req, resBlocked);
    assert.equal(resBlocked.statusCode, 400);
    assert.match(resBlocked.body.message, /UPI payment must be verified/i);

    order.paymentStatus = 'paid';
    stub(Order, 'findOneAndUpdate', async () => ({
      ...order,
      status: 'preparing',
    }));

    const resAllowed = createRes();
    await orderController.updateOrderStatus(req, resAllowed);
    assert.equal(resAllowed.statusCode, 200);
    assert.equal(resAllowed.body.data.status, 'preparing');
  });

  it('getUserOrders and getIncomingOrders exclude pending_checkout by default', async () => {
    const capturedFilters = [];
    const chain = {
      sort() { return this; },
      skip() { return this; },
      limit() { return this; },
      populate() { return this; },
      then(resolve) { return Promise.resolve([]).then(resolve); },
    };

    stub(Order, 'find', (filter) => {
      capturedFilters.push(filter);
      return chain;
    });
    stub(Order, 'countDocuments', async () => 0);
    stub(Shop, 'findOne', async () => ({ _id: new mongoose.Types.ObjectId() }));

    await orderController.getUserOrders(
      { user: { id: new mongoose.Types.ObjectId().toString(), role: 'student' }, query: {} },
      createRes()
    );
    await orderController.getIncomingOrders(
      { user: { id: new mongoose.Types.ObjectId().toString(), role: 'shopkeeper' }, query: {} },
      createRes()
    );

    assert.equal(capturedFilters.length, 2);
    assert.deepEqual(capturedFilters[0].status, { $ne: 'pending_checkout' });
    assert.deepEqual(capturedFilters[1].status, { $ne: 'pending_checkout' });
  });

  it('admin getAdminStats separates totalOrderValue from collectedRevenue (paid only)', async () => {
    const aggregatePipelines = [];
    const countFilters = [];

    stub(User, 'countDocuments', async () => 0);
    stub(Shop, 'countDocuments', async () => 0);
    stub(Shop, 'find', () => ({ select: () => ({ lean: async () => [] }) }));
    stub(Order, 'countDocuments', async (filter = {}) => {
      countFilters.push(filter);
      return 0;
    });
    stub(Order, 'aggregate', async (pipeline) => {
      aggregatePipelines.push(pipeline);
      return [];
    });

    const res = createRes();
    await adminController.getAdminStats({}, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(countFilters[0], { status: { $ne: 'pending_checkout' } });
    // 1st aggregate: totalOrderValue (excludes cancelled & pending_checkout)
    assert.deepEqual(aggregatePipelines[0][0].$match.status, {
      $nin: ['cancelled', 'pending_checkout'],
    });
    // 2nd, 3rd, 4th aggregates: collectedRevenue, revenuePerShop, popularItems (paid only)
    for (let i = 1; i <= 3; i += 1) {
      const match = aggregatePipelines[i][0].$match;
      assert.deepEqual(match.status, { $nin: ['cancelled', 'pending_checkout'] });
      assert.equal(match.paymentStatus, 'paid');
    }
    // 5th aggregate: dailyOrders excludes pending_checkout
    assert.deepEqual(aggregatePipelines[4][0].$match.status, { $ne: 'pending_checkout' });
  });

  it('updateOrderStatus and verifyPickup block completing unpaid counter orders, allow once paid', async () => {
    const shopkeeperId = new mongoose.Types.ObjectId();
    const shopId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();

    const counterOrder = {
      _id: orderId,
      shopId,
      userId: new mongoose.Types.ObjectId(),
      status: 'ready',
      paymentMethod: 'counter',
      paymentStatus: 'unpaid',
      pickupToken: 'PICK-123',
      statusHistory: [],
      save: async () => counterOrder,
    };

    stub(Order, 'findById', async () => counterOrder);
    stub(Order, 'findOne', async () => counterOrder);
    stub(Shop, 'findById', async () => ({ _id: shopId, shopkeeperId }));
    stub(Shop, 'findOne', async () => ({ _id: shopId, shopkeeperId }));

    const reqStatus = {
      user: { id: shopkeeperId.toString(), role: 'shopkeeper' },
      params: { id: orderId.toString() },
      body: { status: 'completed' },
      app: { get: () => null },
    };
    const resBlockedStatus = createRes();
    await orderController.updateOrderStatus(reqStatus, resBlockedStatus);
    assert.equal(resBlockedStatus.statusCode, 400);
    assert.match(resBlockedStatus.body.message, /Counter payment must be confirmed/i);

    const reqPickup = {
      user: { id: shopkeeperId.toString(), role: 'shopkeeper' },
      body: { pickupToken: 'PICK-123' },
      app: { get: () => null },
    };
    const resBlockedPickup = createRes();
    await orderController.verifyPickup(reqPickup, resBlockedPickup);
    assert.equal(resBlockedPickup.statusCode, 400);
    assert.match(resBlockedPickup.body.message, /Counter payment must be confirmed/i);

    // Confirm counter payment, then allow completion
    counterOrder.paymentStatus = 'paid';
    stub(Order, 'findOneAndUpdate', async () => ({
      ...counterOrder,
      status: 'completed',
    }));

    const resAllowedStatus = createRes();
    await orderController.updateOrderStatus(reqStatus, resAllowedStatus);
    assert.equal(resAllowedStatus.statusCode, 200);
    assert.equal(resAllowedStatus.body.data.status, 'completed');
  });

  it('updateOrderPayment prevents duplicate confirmations and cancelled/pending_checkout updates', async () => {
    const shopkeeperId = new mongoose.Types.ObjectId();
    const shopId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();

    const orderDoc = {
      _id: orderId,
      shopId,
      status: 'ready',
      paymentMethod: 'counter',
      paymentStatus: 'paid',
      save: async () => orderDoc,
    };

    stub(Order, 'findById', async () => orderDoc);
    stub(Shop, 'findById', async () => ({ _id: shopId, shopkeeperId }));

    const req = {
      user: { id: shopkeeperId.toString(), role: 'shopkeeper' },
      params: { id: orderId.toString() },
      body: { action: 'confirm' },
    };

    const resDup = createRes();
    await orderController.updateOrderPayment(req, resDup);
    assert.equal(resDup.statusCode, 409);

    orderDoc.paymentStatus = 'unpaid';
    orderDoc.status = 'cancelled';
    const resCancelled = createRes();
    await orderController.updateOrderPayment(req, resCancelled);
    assert.equal(resCancelled.statusCode, 400);

    orderDoc.status = 'pending_checkout';
    const resPending = createRes();
    await orderController.updateOrderPayment(req, resPending);
    assert.equal(resPending.statusCode, 400);
  });
});
