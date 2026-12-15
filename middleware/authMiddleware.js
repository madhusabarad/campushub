const jwt = require('jsonwebtoken');
const User = require('../models/User');

/**
 * Verify a JWT Bearer token, sync the user's current role from the database,
 * and attach the payload to req.user.
 */
const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Not authorized. No token provided.' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const currentUser = await User.findById(decoded.id).select('role tokenVersion').lean();

    if (!currentUser) {
      return res.status(401).json({ success: false, message: 'Not authorized. User no longer exists.' });
    }

    if ((decoded.tokenVersion ?? 0) !== (currentUser.tokenVersion ?? 0)) {
      return res.status(401).json({ success: false, message: 'Not authorized. Session has been invalidated.' });
    }

    req.user = { ...decoded, role: currentUser.role };
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Not authorized. Token is invalid or expired.' });
  }
};

module.exports = protect;
module.exports.protect = protect;
