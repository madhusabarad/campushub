const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');

const Order = require('../models/Order');
const Shop = require('../models/Shop');
const orderController = require('../controllers/orderController');
const { paymentUploadDir } = require('../config/storage');

function createRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    sentFile: null,
    setHeader(k, v) {
      this.headers[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    sendFile(filePath) {
      this.sentFile = filePath;
      return this;
    },
  };
}

describe('Authenticated Payment Proof Retrieval (getPaymentProof)', () => {
  const originals = [];
  const tempFiles = [];

  function stub(obj, key, fn) {
    originals.push([obj, key, obj[key]]);
    obj[key] = fn;
  }

  afterEach(() => {
    while (originals.length > 0) {
      const [obj, key, orig] = originals.pop();
      obj[key] = orig;
    }
    while (tempFiles.length > 0) {
      const f = tempFiles.pop();
      try {
        fs.unlinkSync(f);
      } catch {
        // ignore
      }
    }
  });

  it('allows student owner, assigned shopkeeper, and admin to retrieve payment proof', async () => {
    const ownerId = new mongoose.Types.ObjectId();
    const shopkeeperId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId();
    const shopId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();

    const filename = `test-proof-${Date.now()}.png`;
    const fullPath = path.join(paymentUploadDir, filename);
    fs.mkdirSync(paymentUploadDir, { recursive: true });
    fs.writeFileSync(fullPath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    tempFiles.push(fullPath);

    stub(Order, 'findById', async () => ({
      _id: orderId,
      userId: ownerId,
      shopId,
      paymentProof: `/uploads/payments/${filename}`,
    }));
    stub(Shop, 'findById', async () => ({ _id: shopId, shopkeeperId }));

    for (const user of [
      { id: ownerId.toString(), role: 'student' },
      { id: shopkeeperId.toString(), role: 'shopkeeper' },
      { id: adminId.toString(), role: 'admin' },
    ]) {
      const res = createRes();
      await orderController.getPaymentProof(
        { user, params: { id: orderId.toString() } },
        res
      );
      assert.equal(res.statusCode, 200);
      assert.equal(res.sentFile, path.resolve(fullPath));
      assert.equal(res.headers['Content-Type'], 'image/png');
    }
  });

  it('rejects other students and unassigned shopkeepers with 403', async () => {
    const ownerId = new mongoose.Types.ObjectId();
    const otherStudentId = new mongoose.Types.ObjectId();
    const assignedShopkeeperId = new mongoose.Types.ObjectId();
    const otherShopkeeperId = new mongoose.Types.ObjectId();
    const shopId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();

    stub(Order, 'findById', async () => ({
      _id: orderId,
      userId: ownerId,
      shopId,
      paymentProof: '/uploads/payments/sample.png',
    }));
    stub(Shop, 'findById', async () => ({
      _id: shopId,
      shopkeeperId: assignedShopkeeperId,
    }));

    const resOtherStudent = createRes();
    await orderController.getPaymentProof(
      { user: { id: otherStudentId.toString(), role: 'student' }, params: { id: orderId.toString() } },
      resOtherStudent
    );
    assert.equal(resOtherStudent.statusCode, 403);

    const resOtherShopkeeper = createRes();
    await orderController.getPaymentProof(
      { user: { id: otherShopkeeperId.toString(), role: 'shopkeeper' }, params: { id: orderId.toString() } },
      resOtherShopkeeper
    );
    assert.equal(resOtherShopkeeper.statusCode, 403);
  });

  it('returns 404 when paymentProof is missing or file does not exist on disk', async () => {
    const ownerId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();

    stub(Order, 'findById', async () => ({
      _id: orderId,
      userId: ownerId,
      paymentProof: '',
    }));

    const resNoField = createRes();
    await orderController.getPaymentProof(
      { user: { id: ownerId.toString(), role: 'student' }, params: { id: orderId.toString() } },
      resNoField
    );
    assert.equal(resNoField.statusCode, 404);

    stub(Order, 'findById', async () => ({
      _id: orderId,
      userId: ownerId,
      paymentProof: '/uploads/payments/non-existent-file-12345.png',
    }));

    const resMissingFile = createRes();
    await orderController.getPaymentProof(
      { user: { id: ownerId.toString(), role: 'student' }, params: { id: orderId.toString() } },
      resMissingFile
    );
    assert.equal(resMissingFile.statusCode, 404);
  });
});
