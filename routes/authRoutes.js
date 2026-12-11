const express = require('express');
const router = express.Router();
const {
  register,
  login,
  forgotPassword,
  resetPassword,
} = require('../controllers/authController');
const { createPersistentRateLimiter } = require('../middleware/rateLimitMiddleware');

const forgotPasswordLimiter = createPersistentRateLimiter({
  prefix: 'forgot_password',
  windowMs: 15 * 60 * 1000,
  maxPerIp: 10,
  maxPerEmail: 5,
});

const resetPasswordLimiter = createPersistentRateLimiter({
  prefix: 'reset_password',
  windowMs: 15 * 60 * 1000,
  maxPerIp: 15,
  maxPerEmail: 10,
});

// POST /api/auth/register
router.post('/register', register);

// POST /api/auth/login
router.post('/login', login);

// POST /api/auth/forgot-password
router.post('/forgot-password', forgotPasswordLimiter, forgotPassword);

// POST /api/auth/reset-password
router.post('/reset-password', resetPasswordLimiter, resetPassword);

module.exports = router;
