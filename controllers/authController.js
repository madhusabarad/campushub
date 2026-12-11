
const crypto = require('crypto');
const User = require('../models/User');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const emailService = require('../utils/emailService');

const OTP_EXPIRY_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const GENERIC_FORGOT_MESSAGE =
  'If an account with that email exists, a password reset code has been sent.';

function getOtpHmacSecret() {
  const secret =
    process.env.NODE_ENV === 'production'
      ? process.env.OTP_HMAC_SECRET
      : process.env.OTP_HMAC_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('OTP_HMAC_SECRET is not configured.');
  }
  return secret;
}

function hashResetOtp(email, otp) {
  return crypto
    .createHmac('sha256', getOtpHmacSecret())
    .update(`${String(email).trim().toLowerCase()}:${String(otp).trim()}`)
    .digest('hex');
}

// ─── Register ────────────────────────────────────────────────────────────────
// POST /api/auth/register
// Public registration is restricted to student accounts.
const register = async (req, res) => {
  try {
    const { name, email, password, collegeId } = req.body;

    // Validate required fields
    if (!name || !email || !password || !collegeId) {
      return res.status(400).json({
        message: 'Please provide name, email, password, and collegeId.',
      });
    }

    // Prevent public users from creating privileged accounts
    if (req.body.role && req.body.role !== 'student') {
      return res.status(403).json({
        message: 'Public registration is only available for student accounts.',
      });
    }

    // Check for duplicate email
    const existingUser = await User.findOne({
      email: email.toLowerCase(),
    });

    if (existingUser) {
      return res.status(409).json({
        message: 'An account with this email already exists.',
      });
    }

    // User model pre-save hook handles password hashing.
    // Always create a student account through public registration
    const user = await User.create({
      name,
      email,
      password,
      role: 'student',
      collegeId,
    });

    // Return sanitised user (no password)
    return res.status(201).json({
      message: 'User registered successfully.',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    // Mongoose duplicate-key error
    if (error.code === 11000) {
      return res.status(409).json({
        message: 'An account with this email already exists.',
      });
    }

    console.error('Register error:', error);

    return res.status(500).json({
      message: 'Server error during registration.',
    });
  }
};

// ─── Login ───────────────────────────────────────────────────────────────────
// POST /api/auth/login
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        message: 'Please provide email and password.',
      });
    }

    // Find user and include password for comparison
    const user = await User.findOne({
      email: email.toLowerCase(),
    }).select('+password');

    if (!user) {
      return res.status(401).json({
        message: 'Invalid email or password.',
      });
    }

    // Verify password
    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(401).json({
        message: 'Invalid email or password.',
      });
    }

    // Sign JWT
    const token = jwt.sign(
      { id: user._id, role: user.role, tokenVersion: user.tokenVersion || 0 },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    return res.status(200).json({
      message: 'Login successful.',
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error('Login error:', error);

    return res.status(500).json({
      message: 'Server error during login.',
    });
  }
};

// ─── Forgot Password ─────────────────────────────────────────────────────────
// POST /api/auth/forgot-password
const forgotPassword = async (req, res) => {
  try {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

    if (!rawEmail || !/^\S+@\S+\.\S+$/.test(rawEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.',
      });
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const otpHash = hashResetOtp(rawEmail, otp);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS);
    const cooldownCutoff = new Date(now.getTime() - OTP_RESEND_COOLDOWN_MS);

    // Atomically enforce 60-second resend cooldown and acquire OTP slot
    const user = await User.findOneAndUpdate(
      {
        email: rawEmail,
        $or: [
          { resetOtpLastSentAt: null },
          { resetOtpLastSentAt: { $exists: false } },
          { resetOtpLastSentAt: { $lte: cooldownCutoff } },
        ],
      },
      {
        $set: {
          resetOtpHash: otpHash,
          resetOtpExpiresAt: expiresAt,
          resetOtpAttempts: 0,
          resetOtpLastSentAt: now,
        },
      },
      { new: true }
    );

    if (!user) {
      return res.status(200).json({
        success: true,
        message: GENERIC_FORGOT_MESSAGE,
      });
    }

    try {
      await emailService.sendPasswordResetOtp({
        email: user.email,
        name: user.name,
        otp,
      });
    } catch (mailError) {
      // Clear OTP state on delivery failure while returning generic 200 to prevent enumeration
      await User.updateOne(
        { _id: user._id },
        {
          $set: {
            resetOtpHash: null,
            resetOtpExpiresAt: null,
            resetOtpAttempts: 0,
            resetOtpLastSentAt: null,
          },
        }
      );
      console.error('Forgot password email delivery failed:', mailError.message);
    }

    return res.status(200).json({
      success: true,
      message: GENERIC_FORGOT_MESSAGE,
    });
  } catch (error) {
    console.error('Forgot password error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Server error while processing password reset request.',
    });
  }
};

// ─── Reset Password ──────────────────────────────────────────────────────────
// POST /api/auth/reset-password
const resetPassword = async (req, res) => {
  try {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const rawOtp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!rawEmail || !/^\S+@\S+\.\S+$/.test(rawEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.',
      });
    }

    if (!/^\d{6}$/.test(rawOtp)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid 6-digit verification code.',
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 6 characters long.',
      });
    }

    const expectedHash = hashResetOtp(rawEmail, rawOtp);
    const now = new Date();
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    // Atomically verify OTP, expiry, attempt limit, consume OTP (single-use),
    // update password, and increment tokenVersion to invalidate all prior sessions.
    const updatedUser = await User.findOneAndUpdate(
      {
        email: rawEmail,
        resetOtpHash: expectedHash,
        resetOtpExpiresAt: { $gt: now },
        resetOtpAttempts: { $lt: MAX_OTP_ATTEMPTS },
      },
      {
        $set: {
          password: hashedPassword,
          resetOtpHash: null,
          resetOtpExpiresAt: null,
          resetOtpAttempts: 0,
          resetOtpLastSentAt: null,
        },
        $inc: { tokenVersion: 1 },
      },
      { new: true }
    );

    if (!updatedUser) {
      // Increment failed attempt counter for active reset codes without leaking account status
      await User.updateOne(
        {
          email: rawEmail,
          resetOtpHash: { $ne: null },
          resetOtpAttempts: { $lt: MAX_OTP_ATTEMPTS },
        },
        { $inc: { resetOtpAttempts: 1 } }
      );

      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification code.',
      });
    }

    // Disconnect active Socket.IO connections for this user
    const io = req.app?.get('io');
    if (io && typeof io.in === 'function') {
      io.in(`user:${updatedUser._id}`).disconnectSockets(true);
    }

    return res.status(200).json({
      success: true,
      message: 'Password reset successfully. Please log in with your new password.',
    });
  } catch (error) {
    console.error('Reset password error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Server error while resetting password.',
    });
  }
};

module.exports = { register, login, forgotPassword, resetPassword, hashResetOtp };
