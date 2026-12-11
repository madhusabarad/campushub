const RateLimit = require('../models/RateLimit');

async function consumeRateLimitKey(key, windowMs, maxRequests) {
  const now = new Date();
  const nextExpiry = new Date(now.getTime() + windowMs);

  // Reset expired bucket if present, or atomically increment active bucket
  await RateLimit.deleteMany({ key, expiresAt: { $lte: now } });

  try {
    const doc = await RateLimit.findOneAndUpdate(
      { key },
      {
        $inc: { count: 1 },
        $setOnInsert: { expiresAt: nextExpiry },
      },
      { upsert: true, new: true }
    );
    return doc.count <= maxRequests;
  } catch (err) {
    // Handle upsert race on unique key by retrying increment once
    if (err && err.code === 11000) {
      const doc = await RateLimit.findOneAndUpdate(
        { key },
        { $inc: { count: 1 } },
        { new: true }
      );
      return !doc || doc.count <= maxRequests;
    }
    throw err;
  }
}

function getClientIp(req) {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function createPersistentRateLimiter({
  prefix,
  windowMs = 15 * 60 * 1000,
  maxPerIp = 10,
  maxPerEmail = 5,
}) {
  return async (req, res, next) => {
    try {
      const ip = getClientIp(req);
      const email =
        typeof req.body?.email === 'string'
          ? req.body.email.trim().toLowerCase()
          : '';

      const ipAllowed = await consumeRateLimitKey(
        `${prefix}:ip:${ip}`,
        windowMs,
        maxPerIp
      );

      if (!ipAllowed) {
        return res.status(429).json({
          success: false,
          message: 'Too many requests. Please try again later.',
        });
      }

      if (email) {
        const emailAllowed = await consumeRateLimitKey(
          `${prefix}:email:${email}`,
          windowMs,
          maxPerEmail
        );
        if (!emailAllowed) {
          return res.status(429).json({
            success: false,
            message: 'Too many requests. Please try again later.',
          });
        }
      }

      return next();
    } catch (err) {
      console.error('Rate limit error:', err.message);
      return res.status(503).json({
        success: false,
        message: 'Service temporarily unavailable. Please try again later.',
      });
    }
  };
}

module.exports = {
  consumeRateLimitKey,
  createPersistentRateLimiter,
};
