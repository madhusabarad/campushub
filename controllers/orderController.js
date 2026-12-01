const fs = require('fs');
const path = require('path');
const Notification = require('../models/Notification');
const mongoose = require('mongoose');
const { paymentUploadDir } = require('../config/storage');

const Shop = require('../models/Shop');
const Cart = require('../models/Cart');
const MenuItem = require('../models/MenuItem');
const Order = require('../models/Order');
const User = require('../models/User');

const ORDER_STATUSES = [
  'placed',
  'preparing',
  'ready',
  'completed',
  'cancelled',
];

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

const getPagination = (query) => {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit =
    query.limit === undefined ? DEFAULT_LIMIT : Number(query.limit);

  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > MAX_LIMIT
  ) {
    return null;
  }

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
};

const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');


const getDateFilter = (query) => {
  const filter = {};

  if (query.from !== undefined) {
    if (
      typeof query.from !== 'string' ||
      !query.from.trim()
    ) {
      return { error: 'from must be a valid date.' };
    }

    const fromValue = query.from.trim();
    const from = new Date(fromValue);

    if (Number.isNaN(from.getTime())) {
      return { error: 'from must be a valid date.' };
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(fromValue)) {
      const [year, month, day] = fromValue.split('-').map(Number);

      if (
        from.getUTCFullYear() !== year ||
        from.getUTCMonth() !== month - 1 ||
        from.getUTCDate() !== day
      ) {
        return { error: 'from must be a valid date.' };
      }

      from.setUTCHours(0, 0, 0, 0);
    }

    filter.$gte = from;
  }

  if (query.to !== undefined) {
    if (
      typeof query.to !== 'string' ||
      !query.to.trim()
    ) {
      return { error: 'to must be a valid date.' };
    }

    const toValue = query.to.trim();
    const to = new Date(toValue);

    if (Number.isNaN(to.getTime())) {
      return { error: 'to must be a valid date.' };
    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(toValue)) {
      const [year, month, day] = toValue.split('-').map(Number);

      if (
        to.getUTCFullYear() !== year ||
        to.getUTCMonth() !== month - 1 ||
        to.getUTCDate() !== day
      ) {
        return { error: 'to must be a valid date.' };
      }

      to.setUTCHours(23, 59, 59, 999);
    }

    filter.$lte = to;
  }

  if (
    filter.$gte &&
    filter.$lte &&
    filter.$gte > filter.$lte
  ) {
    return { error: 'from cannot be later than to.' };
  }

  return { filter };
};


const validateStatus = (status) =>
  typeof status === 'string' && ORDER_STATUSES.includes(status);

// POST /api/orders
// Create an order from the logged-in student's cart.
exports.createOrder = async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({
        success: false,
        message: 'Only students can place orders.',
      });
    }

    const cart = await Cart.findOne({ userId: req.user.id });

    if (!cart || cart.items.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Your cart is empty. Add items before placing an order.',
      });
    }

    const menuItemIds = cart.items.map((item) => item.menuItemId);

    const menuItems = await MenuItem.find({
      _id: { $in: menuItemIds },
    });

    const menuItemMap = new Map(
      menuItems.map((item) => [item._id.toString(), item])
    );

    for (const cartItem of cart.items) {
      const menuItem = menuItemMap.get(
        cartItem.menuItemId.toString()
      );

      if (!menuItem) {
        return res.status(400).json({
          success: false,
          message:
            'One or more menu items no longer exist. Please update your cart.',
        });
      }

      if (!menuItem.isAvailable) {
        return res.status(400).json({
          success: false,
          message: `"${menuItem.name}" is currently unavailable.`,
        });
      }

      if (
        !Number.isInteger(cartItem.quantity) ||
        cartItem.quantity < 1
      ) {
        return res.status(400).json({
          success: false,
          message: 'Your cart contains an invalid item quantity.',
        });
      }
    }

    const firstMenuItem = menuItemMap.get(
      cart.items[0].menuItemId.toString()
    );
    const shopId = firstMenuItem.shopId.toString();

    const containsDifferentShop = cart.items.some((cartItem) => {
      const menuItem = menuItemMap.get(
        cartItem.menuItemId.toString()
      );

      return menuItem.shopId.toString() !== shopId;
    });

    if (containsDifferentShop) {
      return res.status(400).json({
        success: false,
        message:
          'Your cart contains items from different shops. Please order from one shop at a time.',
      });
    }

    const shop = await Shop.findById(firstMenuItem.shopId);

    if (!shop) {
      return res.status(400).json({
        success: false,
        message: 'The shop associated with your cart no longer exists.',
      });
    }

    if (!shop.isOpen) {
      return res.status(400).json({
        success: false,
        message:
          'This shop is currently closed. You cannot place an order right now.',
      });
    }

    const orderItems = cart.items.map((cartItem) => {
      const menuItem = menuItemMap.get(
        cartItem.menuItemId.toString()
      );

      return {
        menuItemId: menuItem._id,
        name: menuItem.name,
        quantity: cartItem.quantity,
        price: menuItem.price,
      };
    });

    const totalAmount = orderItems.reduce(
      (total, item) => total + item.price * item.quantity,
      0
    );

    if (!Number.isFinite(totalAmount)) {
      return res.status(400).json({
        success: false,
        message:
          'Unable to calculate your order total. Please update your cart.',
      });
    }

    const checkoutPending = req.body?.checkoutPending === true;

    let order;
    if (checkoutPending) {
      // Remove stale pending_checkout orders from other shops for this student
      await Order.deleteMany({
        userId: req.user.id,
        status: 'pending_checkout',
        shopId: { $ne: shop._id },
      });

      // Reuse existing pending_checkout order for the same shop to avoid duplicates
      order = await Order.findOne({
        userId: req.user.id,
        shopId: shop._id,
        status: 'pending_checkout',
      });

      if (order) {
        order.items = orderItems;
        order.totalAmount = totalAmount;
        order.paymentMethod = 'counter';
        order.paymentStatus = 'unpaid';
        await order.save();
      } else {
        order = await Order.create({
          userId: req.user.id,
          shopId: shop._id,
          items: orderItems,
          totalAmount,
          status: 'pending_checkout',
        });
      }

      return res.status(201).json({
        success: true,
        message: 'Checkout initialized. Please confirm your payment method.',
        data: order,
      });
    }

    order = await Order.create({
      userId: req.user.id,
      shopId: shop._id,
      items: orderItems,
      totalAmount,
    });

    cart.items = [];
    cart.totalAmount = 0;
    await cart.save();

    return res.status(201).json({
      success: true,
      message: 'Order placed successfully.',
      data: order,
    });
  } catch (err) {
    console.error('createOrder error:', err);

    return res.status(500).json({
      success: false,
      message: 'Server error while placing your order.',
    });
  }
};

// POST /api/orders/:id/confirm-counter
// Confirm a pending_checkout order for Pay at Counter and clear the student's cart.
exports.confirmCounterOrder = async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({
        success: false,
        message: 'Only students can confirm orders.',
      });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.',
      });
    }

    if (order.userId.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Access denied.',
      });
    }

    // Idempotent handling for repeated confirmation clicks
    if (order.status === 'placed' && order.paymentMethod === 'counter') {
      return res.status(200).json({
        success: true,
        message: 'Order already confirmed.',
        data: order,
      });
    }

    if (order.status !== 'pending_checkout') {
      return res.status(400).json({
        success: false,
        message: `Order cannot be confirmed from status "${order.status}".`,
      });
    }

    order.status = 'placed';
    order.paymentMethod = 'counter';
    order.paymentStatus = 'unpaid';
    order.statusHistory = [
      ...(order.statusHistory || []),
      {
        status: 'placed',
        changedAt: new Date(),
        note: 'Order confirmed (Pay at Counter)',
      },
    ];
    await order.save();

    await Cart.updateOne(
      { userId: req.user.id },
      { $set: { items: [], totalAmount: 0 } }
    );

    return res.status(200).json({
      success: true,
      message: 'Order confirmed successfully.',
      data: order,
    });
  } catch (err) {
    console.error('confirmCounterOrder error:', err);

    return res.status(500).json({
      success: false,
      message: 'Server error while confirming order.',
    });
  }
};

// GET /api/orders
// Get the logged-in student's orders with pagination and filters.
// Query parameters: page, limit, status, from, to.
exports.getUserOrders = async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({
        success: false,
        message: 'Only students can access this order list.',
      });
    }

    const pagination = getPagination(req.query);

    if (!pagination) {
      return res.status(400).json({
        success: false,
        message:
          'page must be a positive integer and limit must be between 1 and 100.',
      });
    }

    const filter = { userId: req.user.id };

    if (req.query.status !== undefined) {
      if (!validateStatus(req.query.status)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid order status.',
          allowedStatuses: ORDER_STATUSES,
        });
      }

      filter.status = req.query.status;
    } else {
      filter.status = { $ne: 'pending_checkout' };
    }

    const dateResult = getDateFilter(req.query);

    if (dateResult.error) {
      return res.status(400).json({
        success: false,
        message: dateResult.error,
      });
    }

    if (Object.keys(dateResult.filter).length > 0) {
      filter.createdAt = dateResult.filter;
    }

    const { page, limit, skip } = pagination;

    const [orders, total] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .populate('shopId', 'name category'),
      Order.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      count: orders.length,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPreviousPage: page > 1,
      },
      data: orders,
    });
  } catch (err) {
    console.error('getUserOrders error:', err);

    return res.status(500).json({
      success: false,
      message: 'Server error while retrieving your orders.',
    });
  }
};

// GET /api/orders/:id
// Get one order belonging to the logged-in student.
exports.getOrderById = async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({
        success: false,
        message: 'Only students can access this endpoint.',
      });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    const order = await Order.findById(req.params.id)
      .populate('shopId', 'name category');

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.',
      });
    }

    if (order.userId.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Access denied.',
      });
    }

    return res.status(200).json({
      success: true,
      data: order,
    });
  } catch (err) {
    console.error('getOrderById error:', err);

    return res.status(500).json({
      success: false,
      message: 'Server error while retrieving the order.',
    });
  }
};

// PATCH /api/orders/:id/status
// Shopkeepers can advance an order by one valid step.

// PATCH /api/orders/:id/status
// Shopkeepers can advance an order by one valid step.
exports.updateOrderStatus = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    const { status } = req.body;

    if (typeof status !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'A valid order status is required.',
      });
    }

    const allowedTransitions = {
      placed: 'preparing',
      preparing: 'ready',
      ready: 'completed',
    };

    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.',
      });
    }

    const shop = await Shop.findById(order.shopId);

    if (!shop) {
      return res.status(404).json({
        success: false,
        message: 'The shop associated with this order was not found.',
      });
    }

    if (
      !shop.shopkeeperId ||
      shop.shopkeeperId.toString() !== req.user.id
    ) {
      return res.status(403).json({
        success: false,
        message: 'You can only update orders for your assigned shop.',
      });
    }

    const nextStatus = allowedTransitions[order.status];

    if (!nextStatus || status !== nextStatus) {
      return res.status(400).json({
        success: false,
        message: `This order cannot move from "${order.status}" to "${status}".`,
      });
    }

    if (
      order.status === 'placed' &&
      status === 'preparing' &&
      order.paymentMethod === 'upi' &&
      order.paymentStatus !== 'paid'
    ) {
      return res.status(400).json({
        success: false,
        message: 'UPI payment must be verified before preparing this order.',
      });
    }

    const isCounterPayment =
      !order.paymentMethod ||
      order.paymentMethod === 'counter' ||
      order.paymentMethod === 'pay_at_counter';

    if (
      order.status === 'ready' &&
      status === 'completed' &&
      isCounterPayment &&
      order.paymentStatus !== 'paid'
    ) {
      return res.status(400).json({
        success: false,
        message: 'Counter payment must be confirmed before completing this order.',
      });
    }
// Update order status and history
const updatedOrder = await Order.findOneAndUpdate(
  {
    _id: order._id,
    shopId: shop._id,
    status: order.status,
  },
  {
    $set: { status },
    $push: {
      statusHistory: {
        status,
        changedAt: new Date(),
        note: `Order status changed to ${status}`,
      },
    },
  },
  { new: true, runValidators: true }
);

if (!updatedOrder) {
  return res.status(409).json({
    success: false,
    message: 'The order status changed. Refresh and try again.',
  });
}

// Send live status update
const io = req.app.get('io');

if (io) {
  const eventData = {
    orderId: updatedOrder._id,
    orderToken: updatedOrder.orderToken,
    status: updatedOrder.status,
  };

  io.to(`user:${updatedOrder.userId}`).emit('orderStatusChanged', eventData);
  io.to(`shop:${shop._id}`).emit('orderStatusChanged', eventData);
}
// Create notification when order is ready
if (status === 'ready') {
  const notification = await Notification.create({
    userId: updatedOrder.userId,
    orderId: updatedOrder._id,
    message: `Your order ${updatedOrder.orderToken} is ready for pickup!`,
    type: 'order_ready',
  });

  if (io) {
    io.to(`user:${updatedOrder.userId}`).emit(
      'notification',
      notification
    );
  }
}
    
    return res.status(200).json({
      success: true,
      message: `Order status updated to "${status}".`,
      data: updatedOrder,
    });
  } catch (err) {
    console.error('updateOrderStatus error:', err);

    return res.status(500).json({
      success: false,
      message: 'Server error while updating the order status.',
    });
  }
};

// PATCH /api/orders/:id/cancel
// Students may cancel only their own orders that are still placed.
exports.cancelOrder = async (req, res) => {
  try {
    if (req.user.role !== 'student') {
      return res.status(403).json({
        success: false,
        message: 'Only students can cancel orders through this endpoint.',
      });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    const order = await Order.findOneAndUpdate(
      {
        _id: req.params.id,
        userId: req.user.id,
        status: 'placed',
      },
      { $set: { status: 'cancelled' } },
      { new: true, runValidators: true }
    );

    if (!order) {
      const existingOrder = await Order.findOne({
        _id: req.params.id,
        userId: req.user.id,
      }).select('status');

      if (!existingOrder) {
        return res.status(404).json({
          success: false,
          message: 'Order not found.',
        });
      }

      return res.status(400).json({
        success: false,
        messagie: 'Only orders with status "placed" can be cancelled.',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Order cancelled successfully.',
      data: order,
    });
  } catch (err) {
    console.error('cancelOrder error:', err);

    return res.status(500).json({
      success: false,
      message: 'Server error while cancelling the order.',
    });
  }
};


// GET /api/orders/shop/incoming
// Get orders for the logged-in shopkeeper's assigned shop.
// Query parameters: page, limit, status, search, from, to.
exports.getIncomingOrders = async (req, res) => {
  try {
    const pagination = getPagination(req.query);

    if (!pagination) {
      return res.status(400).json({
        success: false,
        message:
          'page must be a positive integer and limit must be between 1 and 100.',
      });
    }

    const shop = await Shop.findOne({
      shopkeeperId: req.user.id,
    });

    if (!shop) {
      return res.status(404).json({
        success: false,
        message: 'No shop is assigned to this shopkeeper.',
      });
    }

    const filter = { shopId: shop._id };

    if (req.query.status !== undefined) {
      if (!validateStatus(req.query.status)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid order status.',
          allowedStatuses: ORDER_STATUSES,
        });
      }

      filter.status = req.query.status;
    } else {
      filter.status = { $ne: 'pending_checkout' };
    }

    const dateResult = getDateFilter(req.query);

    if (dateResult.error) {
      return res.status(400).json({
        success: false,
        message: dateResult.error,
      });
    }

    if (Object.keys(dateResult.filter).length > 0) {
      filter.createdAt = dateResult.filter;
    }

    if (req.query.search !== undefined) {
      if (
        typeof req.query.search !== 'string' ||
        req.query.search.trim().length > 100
      ) {
        return res.status(400).json({
          success: false,
          message: 'search must be a string of at most 100 characters.',
        });
      }

      const search = req.query.search.trim();

      if (search) {
        const escapedSearch = escapeRegex(search);
        const matchingUsers = await User.find({
          $or: [
            { name: { $regex: escapedSearch, $options: 'i' } },
            { email: { $regex: escapedSearch, $options: 'i' } },
          ],
        }).select('_id');

        const matchingUserIds = matchingUsers.map((user) => user._id);

        const searchConditions = [
          { userId: { $in: matchingUserIds } },
        ];

        if (mongoose.isValidObjectId(search)) {
          searchConditions.push({
            _id: new mongoose.Types.ObjectId(search),
          });
        }

        filter.$or = searchConditions;
      }
    }

    const { page, limit, skip } = pagination;

    const [orders, total] = await Promise.all([
      Order.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .populate('userId', 'name email')
        .populate('shopId', 'name category'),
      Order.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      shop: shop.name,
      count: orders.length,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPreviousPage: page > 1,
      },
      data: orders,
    });
  } catch (err) {
    console.error('getIncomingOrders error:', err);

    return res.status(500).json({
      success: false,
      message: 'Server error while retrieving incoming orders.',
    });
  }
};
// Verify order pickup using QR pickup token
exports.verifyPickup = async (req, res) => {
  try {
    const { pickupToken } = req.body;

    if (!pickupToken) {
      return res.status(400).json({
        success: false,
        message: 'Pickup token is required.',
      });
    }

    const shop = await Shop.findOne({ shopkeeperId: req.user.id });

    if (!shop) {
      return res.status(404).json({
        success: false,
        message: 'Shop not found.',
      });
    }

    const order = await Order.findOne({
      pickupToken,
      shopId: shop._id,
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Invalid pickup token.',
      });
    }

    if (order.status !== 'ready') {
      return res.status(400).json({
        success: false,
        message: 'Order is not ready for pickup.',
      });
    }

    const isCounterPayment =
      !order.paymentMethod ||
      order.paymentMethod === 'counter' ||
      order.paymentMethod === 'pay_at_counter';

    if (isCounterPayment && order.paymentStatus !== 'paid') {
      return res.status(400).json({
        success: false,
        message: 'Counter payment must be confirmed before completing this order.',
      });
    }

    order.status = 'completed';
    order.statusHistory.push({
      status: 'completed',
      changedAt: new Date(),
      note: 'Pickup verified by shopkeeper.',
    });

    await order.save();

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${order.userId}`).emit('orderStatusChanged', {
        orderId: order._id,
        orderToken: order.orderToken,
        status: 'completed',
      });
    }

    return res.json({
      success: true,
      message: 'Pickup verified successfully.',
      data: order,
    });
  } catch (err) {
    console.error('verifyPickup error:', err);
    return res.status(500).json({
      success: false,
      message: 'Pickup verification failed.',
    });
  }
};

// POST /api/orders/:id/payment-proof
// Students can upload manual UPI payment proof for their order.
exports.submitPaymentProof = async (req, res) => {
  const cleanupFile = async () => {
    if (req.file?.path) {
      try {
        await fs.promises.unlink(req.file.path);
      } catch (err) {}
    }
  };

  try {
    if (req.user.role !== 'student') {
      await cleanupFile();
      return res.status(403).json({
        success: false,
        message: 'Only students can access this endpoint.',
      });
    }

    if (!mongoose.isValidObjectId(req.params.id)) {
      await cleanupFile();
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    const order = await Order.findById(req.params.id);

    if (!order) {
      await cleanupFile();
      return res.status(404).json({
        success: false,
        message: 'Order not found.',
      });
    }

    if (order.userId.toString() !== req.user.id) {
      await cleanupFile();
      return res.status(403).json({
        success: false,
        message: 'Access denied.',
      });
    }

    if (order.status === 'cancelled' || order.status === 'completed') {
      await cleanupFile();
      return res.status(400).json({
        success: false,
        message: `Cannot submit payment proof for an order with status "${order.status}".`,
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Payment screenshot is required.',
      });
    }

    const utr = req.body.utr !== undefined ? String(req.body.utr).trim() : '';

    if (!/^\d{12}$/.test(utr)) {
      await cleanupFile();
      return res.status(400).json({
        success: false,
        message: 'UTR must be exactly 12 digits.',
      });
    }

    const existingOrder = await Order.findOne({ paymentUtr: utr });

    if (existingOrder) {
      await cleanupFile();
      return res.status(409).json({
        success: false,
        message: 'This UTR was already used',
      });
    }

    const wasPendingCheckout = order.status === 'pending_checkout';

    if (wasPendingCheckout) {
      order.status = 'placed';
      order.statusHistory = [
        ...(order.statusHistory || []),
        {
          status: 'placed',
          changedAt: new Date(),
          note: 'Order placed with UPI payment proof (pending verification)',
        },
      ];
    }

    order.paymentMethod = 'upi';
    order.paymentStatus = 'pending_verification';
    order.paymentUtr = utr;
    order.paymentProof = `/uploads/payments/${req.file.filename}`;
    order.paymentRejectReason = undefined;

    try {
      await order.save();
    } catch (saveErr) {
      await cleanupFile();
      if (saveErr.code === 11000) {
        return res.status(409).json({
          success: false,
          message: 'This UTR was already used',
        });
      }
      throw saveErr;
    }

    if (wasPendingCheckout) {
      await Cart.updateOne(
        { userId: req.user.id },
        { $set: { items: [], totalAmount: 0 } }
      );
    }

    return res.status(200).json({
      success: true,
      message: 'Payment proof submitted successfully.',
      data: order,
    });
  } catch (err) {
    await cleanupFile();
    console.error('submitPaymentProof error:', err);

    return res.status(500).json({
      success: false,
      message: 'Server error while submitting payment proof.',
    });
  }
};

// GET /api/orders/:id/payment-proof
// Retrieve a payment proof screenshot (student owner, assigned shopkeeper, or admin only).
exports.getPaymentProof = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.',
      });
    }

    const isStudentOwner =
      req.user.role === 'student' &&
      order.userId &&
      order.userId.toString() === req.user.id;
    const isAdmin = req.user.role === 'admin';

    let isAssignedShopkeeper = false;
    if (req.user.role === 'shopkeeper') {
      const shop = await Shop.findById(order.shopId);
      isAssignedShopkeeper = Boolean(
        shop && shop.shopkeeperId && shop.shopkeeperId.toString() === req.user.id
      );
    }

    if (!isStudentOwner && !isAssignedShopkeeper && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Access denied.',
      });
    }

    if (!order.paymentProof) {
      return res.status(404).json({
        success: false,
        message: 'Payment proof not found.',
      });
    }

    // Prevent directory traversal by resolving basename inside paymentUploadDir
    const filename = path.basename(order.paymentProof);
    const resolvedDir = path.resolve(paymentUploadDir);
    const filePath = path.resolve(resolvedDir, filename);

    if (!filePath.startsWith(`${resolvedDir}${path.sep}`)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment proof path.',
      });
    }

    await fs.promises.access(filePath);

    const ext = path.extname(filename).toLowerCase();
    const contentType = ext === '.png' ? 'image/png' : 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="payment-proof-${order._id}${ext || '.jpg'}"`
    );

    return res.sendFile(filePath, (err) => {
      if (err && !res.headersSent) {
        return res.status(err.statusCode || 500).json({
          success: false,
          message: 'Unable to retrieve payment proof.',
        });
      }
    });
  } catch (err) {
    if (err.code === 'ENOENT') {
      return res.status(404).json({
        success: false,
        message: 'Payment proof file is no longer available.',
      });
    }

    console.error('getPaymentProof error:', err);
    return res.status(500).json({
      success: false,
      message: 'Server error while retrieving payment proof.',
    });
  }
};

// PATCH /api/orders/:id/payment
// Shopkeeper of that order's shop can confirm or reject payment.
exports.updateOrderPayment = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID.',
      });
    }

    const { action, reason } = req.body;

    if (!action || !['confirm', 'reject'].includes(action)) {
      return res.status(400).json({
        success: false,
        message: 'Action must be either "confirm" or "reject".',
      });
    }

    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.',
      });
    }

    const shop = await Shop.findById(order.shopId);

    if (!shop) {
      return res.status(404).json({
        success: false,
        message: 'The shop associated with this order was not found.',
      });
    }

    if (
      !shop.shopkeeperId ||
      shop.shopkeeperId.toString() !== req.user.id
    ) {
      return res.status(403).json({
        success: false,
        message: 'You can only update orders for your assigned shop.',
      });
    }

    if (order.status === 'cancelled' || order.status === 'pending_checkout') {
      return res.status(400).json({
        success: false,
        message: `Cannot update payment for an order with status "${order.status}".`,
      });
    }

    if (action === 'confirm') {
      if (order.paymentStatus === 'paid') {
        return res.status(409).json({
          success: false,
          message: 'Payment has already been confirmed for this order.',
        });
      }
      order.paymentStatus = 'paid';
      order.paymentRejectReason = undefined;
    } else if (action === 'reject') {
      if (order.paymentStatus === 'paid') {
        return res.status(400).json({
          success: false,
          message: 'Cannot reject a payment that has already been confirmed.',
        });
      }
      order.paymentStatus = 'rejected';
      order.paymentRejectReason = typeof reason === 'string' ? reason.trim() : (reason || '');
      order.paymentUtr = undefined;
    }

    await order.save();

    return res.status(200).json({
      success: true,
      message: `Payment ${action === 'confirm' ? 'confirmed' : 'rejected'} successfully.`,
      data: order,
    });
  } catch (err) {
    console.error('updateOrderPayment error:', err);

    return res.status(500).json({
      success: false,
      message: 'Server error while updating payment status.',
    });
  }
};

