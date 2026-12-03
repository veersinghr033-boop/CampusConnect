const { Item } = require('../models/Item');
const { Claim } = require('../models/Claim');
const { User, USER_ROLES } = require('../models/User');
const { ApiError, asyncHandler } = require('../middleware/errorHandler');
const { deleteFromCloudinary } = require('../config/cloudinary');

function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page || '1', 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit || '20', 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

/**
 * GET /api/admin/stats
 * Aggregate overview metrics for the admin dashboard.
 */
const getDashboardStats = asyncHandler(async (_req, res) => {
  const [
    totalItems,
    lostItems,
    foundItems,
    openItems,
    claimedItems,
    resolvedItems,
    removedItems,
    pendingClaims,
    approvedClaims,
    rejectedClaims,
    totalUsers,
  ] = await Promise.all([
    Item.countDocuments(),
    Item.countDocuments({ reportType: 'lost', 'moderation.isRemoved': false }),
    Item.countDocuments({ reportType: 'found', 'moderation.isRemoved': false }),
    Item.countDocuments({ status: 'open', 'moderation.isRemoved': false }),
    Item.countDocuments({ status: 'claimed', 'moderation.isRemoved': false }),
    Item.countDocuments({ status: 'resolved', 'moderation.isRemoved': false }),
    Item.countDocuments({ 'moderation.isRemoved': true }),
    Claim.countDocuments({ status: 'pending' }),
    Claim.countDocuments({ status: 'approved' }),
    Claim.countDocuments({ status: 'rejected' }),
    User.countDocuments(),
  ]);

  res.json({
    success: true,
    data: {
      items: {
        total: totalItems,
        lost: lostItems,
        found: foundItems,
        open: openItems,
        claimed: claimedItems,
        resolved: resolvedItems,
        removed: removedItems,
      },
      claims: {
        pending: pendingClaims,
        approved: approvedClaims,
        rejected: rejectedClaims,
      },
      users: {
        total: totalUsers,
      },
    },
  });
});

/**
 * GET /api/admin/items
 * List all item reports (including removed) for moderation.
 */
const getAllReports = asyncHandler(async (req, res) => {
  const { reportType, status, isRemoved, search } = req.query;
  const filter = {};

  if (reportType) filter.reportType = String(reportType).toLowerCase();
  if (status) filter.status = String(status).toLowerCase();
  if (isRemoved !== undefined) {
    filter['moderation.isRemoved'] = isRemoved === 'true';
  }
  if (search) {
    const escaped = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(escaped, 'i');
    filter.$or = [{ itemName: rx }, { description: rx }, { location: rx }];
  }

  const { page, limit, skip } = parsePagination(req.query);

  const [items, total] = await Promise.all([
    Item.find(filter)
      .populate('reportedBy', 'name email role campusId department')
      .populate('moderation.removedBy', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Item.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
});

/**
 * GET /api/admin/claims
 * View all claims for verification and review.
 */
const getAllClaims = asyncHandler(async (req, res) => {
  const { status, itemId } = req.query;
  const filter = {};

  if (status) filter.status = String(status).toLowerCase();
  if (itemId) filter.item = itemId;

  const { page, limit, skip } = parsePagination(req.query);

  const [claims, total] = await Promise.all([
    Claim.find(filter)
      .populate({
        path: 'item',
        select: 'itemName reportType category location date status images reportedBy',
        populate: { path: 'reportedBy', select: 'name email role department' },
      })
      .populate('claimant', 'name email role department campusId phone')
      .populate('reviewedBy', 'name email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Claim.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: {
      claims,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
});

/**
 * PATCH /api/admin/claims/:id/review
 * Verify a claim (approve or reject). Approving marks the item as claimed
 * and automatically rejects competing pending claims on the same item.
 */
const reviewClaim = asyncHandler(async (req, res) => {
  const { decision, adminNotes } = req.body;

  if (!['approved', 'rejected'].includes(decision)) {
    throw new ApiError(400, "decision must be 'approved' or 'rejected'");
  }

  const claim = await Claim.findById(req.params.id);
  if (!claim) {
    throw new ApiError(404, 'Claim not found');
  }

  if (claim.status !== 'pending') {
    throw new ApiError(
      400,
      `Claim has already been ${claim.status}`
    );
  }

  const item = await Item.findById(claim.item);
  if (!item) {
    throw new ApiError(404, 'Associated item report no longer exists');
  }

  if (decision === 'approved' && item.moderation?.isRemoved) {
    throw new ApiError(400, 'Cannot approve a claim for a removed listing');
  }

  claim.status = decision;
  claim.adminNotes = adminNotes || '';
  claim.reviewedBy = req.user._id;
  claim.reviewedAt = new Date();
  await claim.save();

  if (decision === 'approved') {
    item.status = 'claimed';
    await item.save();

    await Claim.updateMany(
      {
        item: item._id,
        _id: { $ne: claim._id },
        status: 'pending',
      },
      {
        $set: {
          status: 'rejected',
          adminNotes: 'Another claim was verified and approved for this item.',
          reviewedBy: req.user._id,
          reviewedAt: new Date(),
        },
      }
    );
  } else {
    const remainingPending = await Claim.countDocuments({
      item: item._id,
      status: 'pending',
    });
    if (remainingPending === 0 && item.status === 'claim_pending') {
      item.status = 'open';
      await item.save();
    }
  }

  await claim.populate([
    { path: 'item', select: 'itemName reportType status location date' },
    { path: 'claimant', select: 'name email role campusId department' },
    { path: 'reviewedBy', select: 'name email' },
  ]);

  res.json({
    success: true,
    message: `Claim ${decision} successfully`,
    data: { claim },
  });
});

/**
 * PATCH /api/admin/items/:id/remove
 * Soft-remove an inappropriate listing with an audit trail.
 */
const removeInappropriateItem = asyncHandler(async (req, res) => {
  const { reason } = req.body;
  const item = await Item.findById(req.params.id);

  if (!item) {
    throw new ApiError(404, 'Item report not found');
  }

  item.status = 'removed';
  item.moderation = {
    isRemoved: true,
    removedReason: reason || 'Removed by administrator for policy violation',
    removedBy: req.user._id,
    removedAt: new Date(),
  };
  await item.save();

  // Reject any pending claims on the removed listing
  await Claim.updateMany(
    { item: item._id, status: 'pending' },
    {
      $set: {
        status: 'rejected',
        adminNotes: 'Associated listing was removed by an administrator.',
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
      },
    }
  );

  res.json({
    success: true,
    message: 'Listing removed by administrator',
    data: { item },
  });
});

/**
 * PATCH /api/admin/items/:id/restore
 * Restore a previously soft-removed listing.
 */
const restoreItem = asyncHandler(async (req, res) => {
  const item = await Item.findById(req.params.id);
  if (!item) {
    throw new ApiError(404, 'Item report not found');
  }

  item.status = 'open';
  item.moderation = {
    isRemoved: false,
    removedReason: '',
    removedBy: null,
    removedAt: null,
  };
  await item.save();

  res.json({
    success: true,
    message: 'Listing restored successfully',
    data: { item },
  });
});

/**
 * DELETE /api/admin/items/:id
 * Permanently delete a listing, its claims, and its Cloudinary assets.
 */
const permanentlyDeleteItem = asyncHandler(async (req, res) => {
  const item = await Item.findById(req.params.id);
  if (!item) {
    throw new ApiError(404, 'Item report not found');
  }

  const claims = await Claim.find({ item: item._id });
  const publicIds = [
    ...item.images.map((img) => img.publicId),
    ...claims.flatMap((c) => c.proofImages.map((img) => img.publicId)),
  ].filter(Boolean);

  await Promise.all([
    Claim.deleteMany({ item: item._id }),
    Item.deleteOne({ _id: item._id }),
  ]);

  if (publicIds.length > 0) {
    await Promise.allSettled(
      publicIds.map((publicId) => deleteFromCloudinary(publicId))
    );
  }

  res.json({
    success: true,
    message: 'Listing permanently deleted',
  });
});

/**
 * GET /api/admin/users
 * List users for admin management.
 */
const getUsers = asyncHandler(async (req, res) => {
  const { role, isActive, search } = req.query;
  const filter = {};

  if (role) filter.role = String(role).toLowerCase();
  if (isActive !== undefined) filter.isActive = isActive === 'true';
  if (search) {
    const escaped = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(escaped, 'i');
    filter.$or = [{ name: rx }, { email: rx }, { campusId: rx }];
  }

  const { page, limit, skip } = parsePagination(req.query);

  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: {
      users,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
});

/**
 * PATCH /api/admin/users/:id
 * Activate/deactivate user account or update role.
 */
const updateUser = asyncHandler(async (req, res) => {
  const { isActive, role } = req.body;
  const user = await User.findById(req.params.id);

  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  if (user._id.equals(req.user._id) && isActive === false) {
    throw new ApiError(400, 'You cannot deactivate your own admin account');
  }

  if (isActive !== undefined) {
    user.isActive = Boolean(isActive);
  }
  if (role !== undefined) {
    if (!USER_ROLES.includes(role)) {
      throw new ApiError(400, 'Invalid user role');
    }
    user.role = role;
  }

  await user.save();

  res.json({
    success: true,
    message: 'User updated successfully',
    data: { user },
  });
});

module.exports = {
  getDashboardStats,
  getAllReports,
  getAllClaims,
  reviewClaim,
  removeInappropriateItem,
  restoreItem,
  permanentlyDeleteItem,
  getUsers,
  updateUser,
};
