const mongoose = require('mongoose');
const User = require('../models/User');
const Shop = require('../models/Shop');
const Order = require('../models/Order');
const { buildRevenuePerShop } = require('../utils/adminAnalytics');
const { moveShopkeeperToShop } = require('../utils/shopkeeperAssignment');

const escapeRegex = (value) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const VALID_USER_ROLES = ['student', 'faculty', 'shopkeeper', 'admin'];

// @desc List all users (supports optional server-side search, role filter, and pagination)
// @route GET /api/admin/users
// @access Admin
const getAllUsers = async (req, res) => {
    try {
        const filter = {};
        const rawSearch =
            typeof req.query?.search === 'string' ? req.query.search.trim() : '';
        const rawRole =
            typeof req.query?.role === 'string' ? req.query.role.trim().toLowerCase() : '';

        if (rawRole && rawRole !== 'all') {
            if (!VALID_USER_ROLES.includes(rawRole)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid role filter.',
                });
            }
            filter.role = rawRole;
        }

        if (rawSearch) {
            const safeRegex = { $regex: escapeRegex(rawSearch), $options: 'i' };
            filter.$or = [
                { name: safeRegex },
                { email: safeRegex },
                { collegeId: safeRegex },
            ];
        }

        const hasPagination =
            req.query?.page !== undefined || req.query?.limit !== undefined;
        const page = Math.max(1, parseInt(req.query?.page, 10) || 1);
        const limit = hasPagination
            ? Math.min(100, Math.max(1, parseInt(req.query?.limit, 10) || 20))
            : 0;
        const skip = hasPagination ? (page - 1) * limit : 0;

        let query = User.find(filter)
            .select('-password')
            .sort({ createdAt: -1 });

        if (hasPagination) {
            query = query.skip(skip).limit(limit);
        }

        const [users, matchingTotal, totalRegisteredUsers] = await Promise.all([
            query.lean(),
            User.countDocuments(filter),
            User.countDocuments(),
        ]);

        return res.status(200).json({
            success: true,
            count: users.length,
            totalRegisteredUsers,
            pagination: {
                total: matchingTotal,
                page: hasPagination ? page : 1,
                limit: hasPagination ? limit : matchingTotal || users.length,
                totalPages: hasPagination
                    ? Math.max(1, Math.ceil(matchingTotal / limit))
                    : 1,
            },
            data: users,
        });
    } catch (error) {
        console.error('Get all users error:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to retrieve users.',
        });
    }
};

const ALLOWED_MANAGED_ROLES = ['student', 'faculty', 'shopkeeper'];

// @desc Update a non-admin user's role (student, faculty, shopkeeper)
// @route PATCH /api/admin/users/:userId/role
// @access Admin
const updateUserRole = async (req, res) => {
    try {
        const { userId } = req.params;
        const { role } = req.body;

        if (!mongoose.isValidObjectId(userId)) {
            return res.status(400).json({
                success: false,
                message: 'A valid user ID is required.',
            });
        }

        if (typeof role !== 'string' || !ALLOWED_MANAGED_ROLES.includes(role)) {
            return res.status(400).json({
                success: false,
                message: 'Role must be one of: student, faculty, shopkeeper.',
            });
        }

        if (userId === req.user.id) {
            return res.status(403).json({
                success: false,
                message: 'You cannot change your own role.',
            });
        }

        const targetUser = await User.findById(userId).select('-password');

        if (!targetUser) {
            return res.status(404).json({
                success: false,
                message: 'User not found.',
            });
        }

        if (targetUser.role === 'admin') {
            return res.status(403).json({
                success: false,
                message: 'Existing admin accounts cannot be modified.',
            });
        }

        const previousRole = targetUser.role;

        // If demoting a shopkeeper, clear shop assignments without touching historical orders/requests
        if (previousRole === 'shopkeeper' && role !== 'shopkeeper') {
            await Shop.updateMany(
                { shopkeeperId: targetUser._id },
                { $set: { shopkeeperId: null } }
            );
        }

        targetUser.role = role;
        await targetUser.save();

        return res.status(200).json({
            success: true,
            message: `User role updated to ${role}.`,
            data: targetUser,
        });
    } catch (error) {
        console.error('Update user role error:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to update user role.',
        });
    }
};

// @desc List all shops and their assigned shopkeepers
// @route GET /api/admin/shops
// @access Admin
const getAllShops = async (req, res) => {
    try {
        const shops = await Shop.find()
            .populate('shopkeeperId', 'name email collegeId role')
            .sort({ createdAt: -1 })
            .lean();

        return res.status(200).json({
            success: true,
            count: shops.length,
            data: shops,
        });
    } catch (error) {
        console.error('Get all shops error:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to retrieve shops.',
        });
    }
};

// @desc Assign a shopkeeper to a shop
// @route PATCH /api/admin/shops/:shopId/assign-shopkeeper
// @access Admin

const assignShopkeeper = async (req, res) => {
    try {
        const { shopId } = req.params;
        const { shopkeeperId } = req.body;

        if (
            !mongoose.isValidObjectId(shopId) ||
            !mongoose.isValidObjectId(shopkeeperId)
        ) {
            return res.status(400).json({
                success: false,
                message: 'A valid shop ID and shopkeeper ID are required.',
            });
        }

        const [shop, shopkeeper] = await Promise.all([
            Shop.findById(shopId),
            User.findById(shopkeeperId).select('name email role'),
        ]);

        if (!shop) {
            return res.status(404).json({
                success: false,
                message: 'Shop not found.',
            });
        }

        if (!shopkeeper) {
            return res.status(404).json({
                success: false,
                message: 'User not found.',
            });
        }

        if (shopkeeper.role !== 'shopkeeper') {
            return res.status(400).json({
                success: false,
                message: 'The selected user is not a shopkeeper.',
            });
        }

        if (
            shop.shopkeeperId &&
            shop.shopkeeperId.toString() !== shopkeeper._id.toString() &&
            req.body.confirmReplace !== true
        ) {
            return res.status(409).json({
                success: false,
                message: 'This shop is already assigned to another shopkeeper. Confirm replacement to proceed.',
            });
        }

        const updatedShop = await moveShopkeeperToShop({
            Shop,
            shop,
            shopkeeper,
        });

        return res.status(200).json({
            success: true,
            message: 'Shopkeeper assigned successfully.',
            data: updatedShop,
        });
    } catch (error) {
        console.error('Assign shopkeeper error:', error);

        return res.status(500).json({
            success: false,
            message: 'Failed to assign shopkeeper.',
        });
    }
};


// @desc List all orders
// @route GET /api/admin/orders
// @access Admin
const getAllOrders = async (req, res) => {
    try {
        const orders = await Order.find({ status: { $ne: 'pending_checkout' } })
            .populate('userId', 'name email collegeId role')
            .populate('shopId', 'name category isOpen')
            .sort({ createdAt: -1 })
            .lean();

        return res.status(200).json({
            success: true,
            count: orders.length,
            data: orders,
        });
    } catch (error) {
        console.error('Get all orders error:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to retrieve orders.',
        });
    }
};

// @desc Get admin dashboard statistics and sales analytics
// @route GET /api/admin/stats
// @access Admin
const getAdminStats = async (req, res) => {
    try {
        const [
            totalUsers,
            totalStudents,
            totalShopkeepers,
            totalFaculty,
            totalAdmins,
            totalShops,
            openShops,
            totalOrders,
            placedOrders,
            preparingOrders,
            readyOrders,
            completedOrders,
            cancelledOrders,
            orderTotals,
            collectedRevenueTotals,
            revenuePerShop,
            popularItems,
            dailyOrders,
        ] = await Promise.all([
            User.countDocuments(),
            User.countDocuments({ role: 'student' }),
            User.countDocuments({ role: 'shopkeeper' }),
            User.countDocuments({ role: 'faculty' }),
            User.countDocuments({ role: 'admin' }),
            Shop.countDocuments(),
            Shop.countDocuments({ isOpen: true }),
            Order.countDocuments({ status: { $ne: 'pending_checkout' } }),
            Order.countDocuments({ status: 'placed' }),
            Order.countDocuments({ status: 'preparing' }),
            Order.countDocuments({ status: 'ready' }),
            Order.countDocuments({ status: 'completed' }),
            Order.countDocuments({ status: 'cancelled' }),

            // Order value statistics across confirmed (non-cancelled, non-pending_checkout) orders.
            Order.aggregate([
                {
                    $match: {
                        status: { $nin: ['cancelled', 'pending_checkout'] },
                    },
                },
                {
                    $group: {
                        _id: null,
                        totalOrderValue: { $sum: '$totalAmount' },
                    },
                },
            ]),

            // Collected revenue includes only confirmed paid orders.
            Order.aggregate([
                {
                    $match: {
                        status: { $nin: ['cancelled', 'pending_checkout'] },
                        paymentStatus: 'paid',
                    },
                },
                {
                    $group: {
                        _id: null,
                        collectedRevenue: { $sum: '$totalAmount' },
                    },
                },
            ]),

            // Revenue per shop includes only confirmed paid orders.
            Order.aggregate([
                {
                    $match: {
                        status: { $nin: ['cancelled', 'pending_checkout'] },
                        paymentStatus: 'paid',
                    },
                },
                {
                    $group: {
                        _id: '$shopId',
                        revenue: { $sum: '$totalAmount' },
                        orderCount: { $sum: 1 },
                    },
                },
                {
                    $lookup: {
                        from: Shop.collection.name,
                        localField: '_id',
                        foreignField: '_id',
                        as: 'shop',
                    },
                },
                {
                    $unwind: {
                        path: '$shop',
                        preserveNullAndEmptyArrays: true,
                    },
                },
                {
                    $project: {
                        _id: 0,
                        shopId: '$_id',
                        shopName: { $ifNull: ['$shop.name', 'Unknown shop'] },
                        revenue: 1,
                        orderCount: 1,
                    },
                },
                { $sort: { revenue: -1, shopName: 1 } },
            ]),

            // Rank items by total quantity ordered from confirmed paid orders.
            Order.aggregate([
                {
                    $match: {
                        status: { $nin: ['cancelled', 'pending_checkout'] },
                        paymentStatus: 'paid',
                    },
                },
                { $unwind: '$items' },
                {
                    $group: {
                        _id: {
                            menuItemId: '$items.menuItemId',
                            name: '$items.name',
                        },
                        quantitySold: { $sum: '$items.quantity' },
                        revenue: {
                            $sum: {
                                $multiply: [
                                    '$items.price',
                                    '$items.quantity',
                                ],
                            },
                        },
                    },
                },
                {
                    $project: {
                        _id: 0,
                        menuItemId: '$_id.menuItemId',
                        name: '$_id.name',
                        quantitySold: 1,
                        revenue: 1,
                    },
                },
                { $sort: { quantitySold: -1, name: 1 } },
                { $limit: 10 },
            ]),

            // Count orders per calendar day (UTC), excluding abandoned pending_checkout.
            Order.aggregate([
                {
                    $match: {
                        status: { $ne: 'pending_checkout' },
                        createdAt: { $type: 'date' },
                    },
                },
                {
                    $group: {
                        _id: {
                            $dateToString: {
                                format: '%Y-%m-%d',
                                date: '$createdAt',
                                timezone: 'UTC',
                            },
                        },
                        count: { $sum: 1 },
                    },
                },
                {
                    $project: {
                        _id: 0,
                        date: '$_id',
                        count: 1,
                    },
                },
                { $sort: { date: 1 } },
            ]),
        ]);

        // Include every shop, even if it has no non-cancelled orders.
        const shops = await Shop.find()
            .select('_id name')
            .lean();

        const completeRevenuePerShop = buildRevenuePerShop(
            shops,
            revenuePerShop
        );

        return res.status(200).json({
            success: true,
            data: {
                users: {
                    total: totalUsers,
                    students: totalStudents,
                    shopkeepers: totalShopkeepers,
                    faculty: totalFaculty,
                    admins: totalAdmins,
                },
                shops: {
                    total: totalShops,
                    open: openShops,
                    closed: totalShops - openShops,
                },
                orders: {
                    total: totalOrders,
                    placed: placedOrders,
                    preparing: preparingOrders,
                    ready: readyOrders,
                    completed: completedOrders,
                    cancelled: cancelledOrders,
                },
                totalOrderValue: orderTotals[0]?.totalOrderValue || 0,
                collectedRevenue: collectedRevenueTotals[0]?.collectedRevenue || 0,
                revenuePerShop: completeRevenuePerShop,
                popularItems,
                dailyOrders,
            },
        });
    } catch (error) {
        console.error('Get admin statistics error:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to retrieve admin statistics.',
        });
    }
};

module.exports = {
    getAllUsers,
    updateUserRole,
    getAllShops,
    assignShopkeeper,
    getAllOrders,
    getAdminStats,
};
