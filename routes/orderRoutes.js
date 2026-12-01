
const express = require('express');
const router = express.Router();

const authMiddleware = require('../middleware/authMiddleware');
const shopkeeperMiddleware = require('../middleware/shopkeeperMiddleware');
const { uploadPaymentProof } = require('../middleware/paymentUploadMiddleware');

const {
  createOrder,
  confirmCounterOrder,
  getUserOrders,
  getOrderById,
  getIncomingOrders,
  updateOrderStatus,
  cancelOrder,
  verifyPickup,
  submitPaymentProof,
  getPaymentProof,
  updateOrderPayment,
} = require('../controllers/orderController');

router.use(authMiddleware);
router.post('/verify-pickup', shopkeeperMiddleware, verifyPickup);

router.post('/', createOrder);
router.post('/:id/confirm-counter', confirmCounterOrder);
router.get('/', getUserOrders);

// Student payment proof submission & authenticated retrieval
router.post('/:id/payment-proof', uploadPaymentProof, submitPaymentProof);
router.get('/:id/payment-proof', getPaymentProof);

// Shopkeeper-only order endpoints
router.get('/shop/incoming', shopkeeperMiddleware, getIncomingOrders);
router.patch('/:id/status', shopkeeperMiddleware, updateOrderStatus);
router.patch('/:id/payment', shopkeeperMiddleware, updateOrderPayment);

// Student cancellation; the controller checks the user's role and ownership.
router.patch('/:id/cancel', cancelOrder);

router.get('/:id', getOrderById);

module.exports = router;
