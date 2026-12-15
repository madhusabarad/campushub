const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const User = require('../models/User');
const Shop = require('../models/Shop');
const Order = require('../models/Order');
const Xerox = require('../models/Xerox');
const adminController = require('../controllers/adminController');
const orderController = require('../controllers/orderController');
const xeroxController = require('../controllers/xeroxController');
const authMiddleware = require('../middleware/authMiddleware');
const shopkeeperMiddleware = require('../middleware/shopkeeperMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');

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

describe('Admin Role Management & Security', () => {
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

  it('promotes a student to shopkeeper and faculty', async () => {
    const adminId = new mongoose.Types.ObjectId().toString();
    const userId = new mongoose.Types.ObjectId();

    const userDoc = {
      _id: userId,
      name: 'Ravi Student',
      email: 'ravi@college.edu',
      role: 'student',
      save: async () => userDoc,
    };

    stub(User, 'findById', () => ({
      select: async () => userDoc,
    }));

    const resShopkeeper = createRes();
    await adminController.updateUserRole(
      { user: { id: adminId, role: 'admin' }, params: { userId: userId.toString() }, body: { role: 'shopkeeper' } },
      resShopkeeper
    );
    assert.equal(resShopkeeper.statusCode, 200);
    assert.equal(userDoc.role, 'shopkeeper');

    const resFaculty = createRes();
    stub(Shop, 'updateMany', async () => ({ modifiedCount: 0 }));
    await adminController.updateUserRole(
      { user: { id: adminId, role: 'admin' }, params: { userId: userId.toString() }, body: { role: 'faculty' } },
      resFaculty
    );
    assert.equal(resFaculty.statusCode, 200);
    assert.equal(userDoc.role, 'faculty');
  });

  it('prevents admin escalation, self-demotion, and modifying existing admins', async () => {
    const adminId = new mongoose.Types.ObjectId();
    const otherAdminId = new mongoose.Types.ObjectId();

    const resEscalate = createRes();
    await adminController.updateUserRole(
      { user: { id: adminId.toString(), role: 'admin' }, params: { userId: otherAdminId.toString() }, body: { role: 'admin' } },
      resEscalate
    );
    assert.equal(resEscalate.statusCode, 400);

    const resSelf = createRes();
    await adminController.updateUserRole(
      { user: { id: adminId.toString(), role: 'admin' }, params: { userId: adminId.toString() }, body: { role: 'student' } },
      resSelf
    );
    assert.equal(resSelf.statusCode, 403);

    stub(User, 'findById', () => ({
      select: async () => ({ _id: otherAdminId, role: 'admin' }),
    }));
    const resOtherAdmin = createRes();
    await adminController.updateUserRole(
      { user: { id: adminId.toString(), role: 'admin' }, params: { userId: otherAdminId.toString() }, body: { role: 'student' } },
      resOtherAdmin
    );
    assert.equal(resOtherAdmin.statusCode, 403);
  });

  it('demoting a shopkeeper clears shop assignments without touching orders', async () => {
    const adminId = new mongoose.Types.ObjectId().toString();
    const keeperId = new mongoose.Types.ObjectId();
    let clearedFilter = null;
    let clearedUpdate = null;

    const keeperDoc = {
      _id: keeperId,
      name: 'Arjun',
      role: 'shopkeeper',
      save: async () => keeperDoc,
    };

    stub(User, 'findById', () => ({
      select: async () => keeperDoc,
    }));
    stub(Shop, 'updateMany', async (filter, update) => {
      clearedFilter = filter;
      clearedUpdate = update;
      return { modifiedCount: 1 };
    });

    const res = createRes();
    await adminController.updateUserRole(
      { user: { id: adminId, role: 'admin' }, params: { userId: keeperId.toString() }, body: { role: 'student' } },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(keeperDoc.role, 'student');
    assert.deepEqual(clearedFilter, { shopkeeperId: keeperId });
    assert.deepEqual(clearedUpdate, { $set: { shopkeeperId: null } });
  });

  it('assignShopkeeper prevents accidental replacement unless confirmReplace is true', async () => {
    const shopId = new mongoose.Types.ObjectId();
    const oldKeeperId = new mongoose.Types.ObjectId();
    const newKeeperId = new mongoose.Types.ObjectId();

    const shopDoc = {
      _id: shopId,
      name: 'Campus Bakery',
      shopkeeperId: oldKeeperId,
      save: async () => shopDoc,
      populate: async () => shopDoc,
    };

    stub(Shop, 'findById', async () => shopDoc);
    stub(Shop, 'updateMany', async () => ({ modifiedCount: 0 }));
    stub(User, 'findById', () => ({
      select: async () => ({ _id: newKeeperId, name: 'New Keeper', role: 'shopkeeper' }),
    }));

    const resConflict = createRes();
    await adminController.assignShopkeeper(
      { params: { shopId: shopId.toString() }, body: { shopkeeperId: newKeeperId.toString() } },
      resConflict
    );
    assert.equal(resConflict.statusCode, 409);

    const resConfirmed = createRes();
    await adminController.assignShopkeeper(
      { params: { shopId: shopId.toString() }, body: { shopkeeperId: newKeeperId.toString(), confirmReplace: true } },
      resConfirmed
    );
    assert.equal(resConfirmed.statusCode, 200);
    assert.equal(shopDoc.shopkeeperId, newKeeperId);
  });

  it('authMiddleware syncs live DB role so old JWT cannot retain revoked shopkeeper privileges', async () => {
    const prevSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test_secret_for_role_sync';

    try {
      const userId = new mongoose.Types.ObjectId();
      const staleToken = jwt.sign({ id: userId.toString(), role: 'shopkeeper' }, process.env.JWT_SECRET);

      stub(User, 'findById', () => ({
        select: () => ({
          lean: async () => ({ _id: userId, role: 'student' }),
        }),
      }));

      const req = { headers: { authorization: `Bearer ${staleToken}` } };
      const resAuth = createRes();
      let nextCalled = false;

      await authMiddleware(req, resAuth, () => {
        nextCalled = true;
      });

      assert.equal(nextCalled, true);
      assert.equal(req.user.role, 'student');

      const resGuard = createRes();
      let guardNext = false;
      shopkeeperMiddleware(req, resGuard, () => {
        guardNext = true;
      });
      assert.equal(guardNext, false);
      assert.equal(resGuard.statusCode, 403);
    } finally {
      process.env.JWT_SECRET = prevSecret;
    }
  });

  it('adminMiddleware rejects non-admin and unauthenticated requests', () => {
    const resUnauth = createRes();
    adminMiddleware({}, resUnauth, () => {});
    assert.equal(resUnauth.statusCode, 401);

    const resStudent = createRes();
    adminMiddleware({ user: { id: 'u1', role: 'student' } }, resStudent, () => {});
    assert.equal(resStudent.statusCode, 403);
  });

  it('Xerox shopkeeper receives Xerox requests and is isolated from unrelated shop orders', async () => {
    const xeroxKeeperId = new mongoose.Types.ObjectId();
    const xeroxShopId = new mongoose.Types.ObjectId();
    let capturedOrderFilter = null;
    let capturedXeroxFilter = null;

    stub(Shop, 'findOne', async () => ({ _id: xeroxShopId, name: 'Campus Xerox', category: 'xerox' }));
    stub(Order, 'find', (filter) => {
      capturedOrderFilter = filter;
      return {
        sort() { return this; },
        skip() { return this; },
        limit() { return this; },
        populate() { return this; },
        then(resolve) { return Promise.resolve([]).then(resolve); },
      };
    });
    stub(Order, 'countDocuments', async () => 0);
    stub(Xerox, 'find', (filter) => {
      capturedXeroxFilter = filter;
      return {
        sort() { return this; },
        limit: async () => [],
      };
    });

    await orderController.getIncomingOrders(
      { user: { id: xeroxKeeperId.toString(), role: 'shopkeeper' }, query: {} },
      createRes()
    );
    await xeroxController.getShopkeeperRequests(
      { user: { id: xeroxKeeperId.toString(), role: 'shopkeeper' } },
      createRes(),
      () => {}
    );

    assert.equal(capturedOrderFilter.shopId, xeroxShopId);
    assert.deepEqual(capturedXeroxFilter.$or, [
      { shopkeeper: null, status: 'pending' },
      { shopkeeper: xeroxKeeperId.toString() },
    ]);
  });

  it('getAllUsers supports server-side search, role filtering, pagination, and excludes passwords', async () => {
    let capturedFilter = null;
    let capturedSelect = null;
    let capturedSkip = null;
    let capturedLimit = null;

    const chain = {
      select(sel) {
        capturedSelect = sel;
        return this;
      },
      sort() {
        return this;
      },
      skip(n) {
        capturedSkip = n;
        return this;
      },
      limit(n) {
        capturedLimit = n;
        return this;
      },
      lean: async () => [{ _id: 'u1', name: 'Ravi', email: 'ravi@college.edu', role: 'student' }],
    };

    stub(User, 'find', (filter) => {
      capturedFilter = filter;
      return chain;
    });
    stub(User, 'countDocuments', async (f) => (f && Object.keys(f).length > 0 ? 1 : 42));

    const res = createRes();
    await adminController.getAllUsers(
      { query: { search: 'ravi', role: 'student', page: '2', limit: '10' } },
      res
    );

    assert.equal(res.statusCode, 200);
    assert.equal(capturedSelect, '-password');
    assert.equal(capturedFilter.role, 'student');
    assert.equal(capturedFilter.$or.length, 3);
    assert.equal(capturedSkip, 10);
    assert.equal(capturedLimit, 10);
    assert.equal(res.body.totalRegisteredUsers, 42);
    assert.deepEqual(res.body.pagination, {
      total: 1,
      page: 2,
      limit: 10,
      totalPages: 1,
    });

    const resBadRole = createRes();
    await adminController.getAllUsers({ query: { role: 'superadmin' } }, resBadRole);
    assert.equal(resBadRole.statusCode, 400);
  });
});
