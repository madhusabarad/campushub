const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

const User = require('../models/User');
const RateLimit = require('../models/RateLimit');
const emailService = require('../utils/emailService');
const authController = require('../controllers/authController');
const authMiddleware = require('../middleware/authMiddleware');
const { createPersistentRateLimiter } = require('../middleware/rateLimitMiddleware');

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

describe('Forgot Password & Session Invalidation', () => {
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

  it('User schema includes hidden OTP fields and tokenVersion defaulting to 0', () => {
    assert.equal(User.schema.path('tokenVersion').defaultValue, 0);
    for (const field of [
      'resetOtpHash',
      'resetOtpExpiresAt',
      'resetOtpAttempts',
      'resetOtpLastSentAt',
    ]) {
      assert.equal(User.schema.path(field).options.select, false);
    }
  });

  it('requires dedicated OTP_HMAC_SECRET in production (never falls back to JWT_SECRET)', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevOtpSecret = process.env.OTP_HMAC_SECRET;
    const prevJwtSecret = process.env.JWT_SECRET;

    try {
      process.env.NODE_ENV = 'production';
      delete process.env.OTP_HMAC_SECRET;
      process.env.JWT_SECRET = 'jwt_only_secret';

      assert.throws(() => authController.hashResetOtp('ravi@college.edu', '123456'), /OTP_HMAC_SECRET/);

      process.env.OTP_HMAC_SECRET = 'dedicated_prod_otp_secret';
      const hash = authController.hashResetOtp('ravi@college.edu', '123456');
      assert.equal(typeof hash, 'string');
      assert.equal(hash.length, 64);
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.OTP_HMAC_SECRET = prevOtpSecret;
      process.env.JWT_SECRET = prevJwtSecret;
    }
  });

  it('forgotPassword prevents account enumeration and atomically enforces 60s resend cooldown', async () => {
    const prevSecret = process.env.OTP_HMAC_SECRET;
    process.env.OTP_HMAC_SECRET = 'test_hmac_secret';

    try {
      const sentPayloads = [];
      stub(emailService, 'sendPasswordResetOtp', async (payload) => {
        sentPayloads.push(payload);
        return true;
      });

      // 1. Non-existent email returns generic 200 without sending email
      stub(User, 'findOneAndUpdate', async () => null);
      const resMissing = createRes();
      await authController.forgotPassword(
        { body: { email: 'nobody@college.edu' } },
        resMissing
      );
      assert.equal(resMissing.statusCode, 200);
      assert.equal(sentPayloads.length, 0);

      // 2. Concurrent requests: only the first acquires the atomic cooldown lock and sends 1 email
      const userId = new mongoose.Types.ObjectId();
      let storedUpdate = null;
      let lockAcquired = false;

      stub(User, 'findOneAndUpdate', async (_query, update) => {
        if (lockAcquired) return null;
        lockAcquired = true;
        storedUpdate = update;
        return { _id: userId, name: 'Ravi', email: 'ravi@college.edu' };
      });

      const res1 = createRes();
      const res2 = createRes();
      await Promise.all([
        authController.forgotPassword({ body: { email: 'ravi@college.edu' } }, res1),
        authController.forgotPassword({ body: { email: 'ravi@college.edu' } }, res2),
      ]);

      assert.equal(res1.statusCode, 200);
      assert.equal(res2.statusCode, 200);
      assert.equal(res1.body.message, res2.body.message);
      assert.equal(sentPayloads.length, 1);
      assert.match(sentPayloads[0].otp, /^\d{6}$/);
      assert.equal(
        storedUpdate.$set.resetOtpHash,
        authController.hashResetOtp('ravi@college.edu', sentPayloads[0].otp)
      );
    } finally {
      process.env.OTP_HMAC_SECRET = prevSecret;
    }
  });

  it('forgotPassword clears OTP state and returns generic 200 if Brevo delivery fails', async () => {
    const prevSecret = process.env.OTP_HMAC_SECRET;
    process.env.OTP_HMAC_SECRET = 'test_hmac_secret';

    try {
      const updates = [];
      stub(User, 'findOneAndUpdate', async () => ({
        _id: new mongoose.Types.ObjectId(),
        name: 'Ravi',
        email: 'ravi@college.edu',
      }));
      stub(User, 'updateOne', async (_q, update) => {
        updates.push(update);
        return { modifiedCount: 1 };
      });
      stub(emailService, 'sendPasswordResetOtp', async () => {
        throw new Error('Brevo down');
      });

      const res = createRes();
      await authController.forgotPassword(
        { body: { email: 'ravi@college.edu' } },
        res
      );
      assert.equal(res.statusCode, 200);
      assert.match(res.body.message, /If an account with that email exists/i);
      assert.equal(updates.length, 1);
      assert.equal(updates[0].$set.resetOtpHash, null);
      assert.equal(updates[0].$set.resetOtpLastSentAt, null);
    } finally {
      process.env.OTP_HMAC_SECRET = prevSecret;
    }
  });

  it('resetPassword atomically verifies OTP, hashes password, increments tokenVersion, and disconnects sockets', async () => {
    const prevSecret = process.env.OTP_HMAC_SECRET;
    process.env.OTP_HMAC_SECRET = 'test_hmac_secret';

    try {
      const userId = new mongoose.Types.ObjectId();
      const otp = '654321';
      const expectedHash = authController.hashResetOtp('ravi@college.edu', otp);
      let otpConsumed = false;
      let disconnectedRoom = null;

      stub(User, 'findOneAndUpdate', async (query, update) => {
        if (
          query.email === 'ravi@college.edu' &&
          query.resetOtpHash === expectedHash &&
          !otpConsumed
        ) {
          otpConsumed = true;
          assert.equal(update.$set.resetOtpHash, null);
          assert.equal(update.$inc.tokenVersion, 1);
          assert.ok(await bcrypt.compare('NewPass@123', update.$set.password));
          return { _id: userId, tokenVersion: 1 };
        }
        return null;
      });
      stub(User, 'updateOne', async () => ({ modifiedCount: 1 }));

      const mockIo = {
        in(room) {
          return {
            disconnectSockets() {
              disconnectedRoom = room;
            },
          };
        },
      };

      const req = {
        body: { email: 'ravi@college.edu', otp, newPassword: 'NewPass@123' },
        app: { get: (k) => (k === 'io' ? mockIo : null) },
      };

      // Concurrent/first request succeeds
      const [res1, res2] = await Promise.all([
        (async () => {
          const r = createRes();
          await authController.resetPassword(req, r);
          return r;
        })(),
        (async () => {
          const r = createRes();
          await authController.resetPassword(req, r);
          return r;
        })(),
      ]);

      const statuses = [res1.statusCode, res2.statusCode].sort();
      assert.deepEqual(statuses, [200, 400]);
      assert.equal(disconnectedRoom, `user:${userId}`);
    } finally {
      process.env.OTP_HMAC_SECRET = prevSecret;
    }
  });

  it('authMiddleware invalidates JWTs issued before password reset (tokenVersion mismatch)', async () => {
    const prevSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test_jwt_secret';

    try {
      const userId = new mongoose.Types.ObjectId();
      const oldToken = jwt.sign({ id: userId.toString(), role: 'student', tokenVersion: 0 }, process.env.JWT_SECRET);
      const newToken = jwt.sign({ id: userId.toString(), role: 'student', tokenVersion: 1 }, process.env.JWT_SECRET);

      stub(User, 'findById', () => ({
        select: () => ({
          lean: async () => ({ _id: userId, role: 'student', tokenVersion: 1 }),
        }),
      }));

      const resOld = createRes();
      let oldNext = false;
      await authMiddleware({ headers: { authorization: `Bearer ${oldToken}` } }, resOld, () => {
        oldNext = true;
      });
      assert.equal(oldNext, false);
      assert.equal(resOld.statusCode, 401);

      const resNew = createRes();
      let newNext = false;
      await authMiddleware({ headers: { authorization: `Bearer ${newToken}` } }, resNew, () => {
        newNext = true;
      });
      assert.equal(newNext, true);
    } finally {
      process.env.JWT_SECRET = prevSecret;
    }
  });

  it('persistent rate limiter blocks requests exceeding limit with 429', async () => {
    let counts = new Map();
    stub(RateLimit, 'deleteMany', async () => ({ deletedCount: 0 }));
    stub(RateLimit, 'findOneAndUpdate', async ({ key }) => {
      const next = (counts.get(key) || 0) + 1;
      counts.set(key, next);
      return { key, count: next };
    });

    const limiter = createPersistentRateLimiter({
      prefix: 'test_forgot',
      windowMs: 60_000,
      maxPerIp: 2,
      maxPerEmail: 2,
    });

    const req = { ip: '10.0.0.1', headers: {}, body: { email: 'a@college.edu' } };
    let passed = 0;
    for (let i = 0; i < 3; i += 1) {
      const res = createRes();
      await limiter(req, res, () => {
        passed += 1;
      });
      if (i < 2) {
        assert.equal(passed, i + 1);
      } else {
        assert.equal(res.statusCode, 429);
      }
    }
  });
});
