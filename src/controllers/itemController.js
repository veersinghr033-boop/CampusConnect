const { Item, ITEM_STATUSES } = require('../models/Item');
const { Claim } = require('../models/Claim');
const { ApiError, asyncHandler } = require('../middleware/errorHandler');
const {
  uploadManyToCloudinary,
  deleteFromCloudinary,
} = require('../config/cloudinary');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page || '1', 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit || '12', 10) || 12));
  return { page, limit, skip: (page - 1) * limit };
}

/**
 * POST /api/items
 * Report a lost or found item with optional Cloudinary image uploads.
 */
const createItem = asyncHandler(async (req, res) => {
  const {
    reportType,
    itemName,
    description,
    category,
    location,
    date,
    contactInfo,
    pickupLocation,
  } = req.body;

  if (!reportType || !itemName || !description || !location || !date) {
    throw new ApiError(
      400,
      'reportType, itemName, description, location, and date are required'
    );
  }

  const parsedDate = new Date(date);
  if (Number.isNaN(parsedDate.getTime())) {
    throw new ApiError(400, 'Please provide a valid date');
  }

  let uploadedImages = [];
  if (req.files && req.files.length > 0) {
    uploadedImages = await uploadManyToCloudinary(req.files, 'items');
  }

  try {
    const item = await Item.create({
      reportType: String(reportType).toLowerCase(),
      itemName,
      description,
      category: category ? String(category).toLowerCase() : 'other',
      location,
      date: parsedDate,
      contactInfo,
      pickupLocation,
      images: uploadedImages.map((img) => ({
        url: img.url,
        publicId: img.publicId,
      })),
      reportedBy: req.user._id,
    });

    await item.populate('reportedBy', 'name email role department campusId');

    res.status(201).json({
      success: true,
      message: `${item.reportType === 'lost' ? 'Lost' : 'Found'} item reported successfully`,
      data: { item },
    });
  } catch (err) {
    if (uploadedImages.length > 0) {
      await Promise.allSettled(
        uploadedImages.map((img) => deleteFromCloudinary(img.publicId))
      );
    }
    throw err;
  }
});

/**
 * GET /api/items
 * Search, filter, sort, and paginate reported items.
 */
const getItems = asyncHandler(async (req, res) => {
  const {
    q,
    search,
    reportType,
    category,
    location,
    status,
    dateFrom,
    dateTo,
    reportedBy,
    sortBy = 'newest',
  } = req.query;

  const filter = {
    'moderation.isRemoved': false,
  };

  if (reportType) {
    filter.reportType = String(reportType).toLowerCase();
  }
  if (category) {
    filter.category = String(category).toLowerCase();
  }
  if (status && status !== 'removed') {
    filter.status = String(status).toLowerCase();
  } else {
    filter.status = { $ne: 'removed' };
  }
  if (reportedBy) {
    filter.reportedBy = reportedBy;
  }
  if (location) {
    filter.location = { $regex: escapeRegex(location), $options: 'i' };
  }

  const keyword = (q || search || '').trim();
  if (keyword) {
    const rx = new RegExp(escapeRegex(keyword), 'i');
    filter.$or = [
      { itemName: rx },
      { description: rx },
      { location: rx },
      { category: rx },
    ];
  }

  if (dateFrom || dateTo) {
    filter.date = {};
    if (dateFrom) {
      const from = new Date(dateFrom);
      if (Number.isNaN(from.getTime())) {
        throw new ApiError(400, 'Invalid dateFrom query parameter');
      }
      filter.date.$gte = from;
    }
    if (dateTo) {
      const to = new Date(dateTo);
      if (Number.isNaN(to.getTime())) {
        throw new ApiError(400, 'Invalid dateTo query parameter');
      }
      filter.date.$lte = to;
    }
  }

  const sortMap = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    date_desc: { date: -1 },
    date_asc: { date: 1 },
  };
  const sort = sortMap[sortBy] || sortMap.newest;

  const { page, limit, skip } = parsePagination(req.query);

  const [items, total] = await Promise.all([
    Item.find(filter)
      .populate('reportedBy', 'name email role department campusId')
      .sort(sort)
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
 * GET /api/items/my
 * List all items reported by the currently authenticated user, with claim counts.
 */
const getMyItems = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { reportedBy: req.user._id };

  if (req.query.reportType) {
    filter.reportType = String(req.query.reportType).toLowerCase();
  }
  if (req.query.status) {
    filter.status = String(req.query.status).toLowerCase();
  }

  const [items, total] = await Promise.all([
    Item.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Item.countDocuments(filter),
  ]);

  const itemIds = items.map((item) => item._id);
  const claimStats = itemIds.length
    ? await Claim.aggregate([
        { $match: { item: { $in: itemIds } } },
        {
          $group: {
            _id: '$item',
            totalClaims: { $sum: 1 },
            pendingClaims: {
              $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] },
            },
          },
        },
      ])
    : [];

  const statsMap = new Map(
    claimStats.map((entry) => [
      entry._id.toString(),
      { totalClaims: entry.totalClaims, pendingClaims: entry.pendingClaims },
    ])
  );

  const enrichedItems = items.map((item) => ({
    ...item,
    claimSummary: statsMap.get(item._id.toString()) || {
      totalClaims: 0,
      pendingClaims: 0,
    },
  }));

  res.json({
    success: true,
    data: {
      items: enrichedItems,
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
 * GET /api/items/:id
 * Fetch single item report details.
 */
const getItemById = asyncHandler(async (req, res) => {
  const item = await Item.findById(req.params.id).populate(
    'reportedBy',
    'name email role department campusId phone'
  );

  if (!item) {
    throw new ApiError(404, 'Item report not found');
  }

  const isOwner =
    req.user && item.reportedBy && item.reportedBy._id.equals(req.user._id);
  const isAdmin = req.user && req.user.role === 'admin';

  if (item.moderation?.isRemoved && !isOwner && !isAdmin) {
    throw new ApiError(404, 'Item report not found');
  }

  const pendingClaimsCount = await Claim.countDocuments({
    item: item._id,
    status: 'pending',
  });

  res.json({
    success: true,
    data: {
      item,
      pendingClaimsCount,
    },
  });
});

/**
 * PATCH /api/items/:id
 * Update an item report (owner or admin). Supports adding/removing images.
 */
const updateItem = asyncHandler(async (req, res) => {
  const item = await Item.findById(req.params.id);
  if (!item) {
    throw new ApiError(404, 'Item report not found');
  }

  const isOwner = item.reportedBy.equals(req.user._id);
  const isAdmin = req.user.role === 'admin';
  if (!isOwner && !isAdmin) {
    throw new ApiError(403, 'You are not authorized to update this report');
  }

  if (item.moderation?.isRemoved && !isAdmin) {
    throw new ApiError(400, 'Removed listings cannot be edited');
  }

  const updatableFields = [
    'reportType',
    'itemName',
    'description',
    'category',
    'location',
    'contactInfo',
    'pickupLocation',
  ];

  for (const field of updatableFields) {
    if (req.body[field] !== undefined) {
      item[field] = req.body[field];
    }
  }

  if (req.body.date !== undefined) {
    const parsedDate = new Date(req.body.date);
    if (Number.isNaN(parsedDate.getTime())) {
      throw new ApiError(400, 'Please provide a valid date');
    }
    item.date = parsedDate;
  }

  // Handle removal of existing images by publicId
  let removePublicIds = [];
  if (req.body.removePublicIds) {
    if (Array.isArray(req.body.removePublicIds)) {
      removePublicIds = req.body.removePublicIds;
    } else if (typeof req.body.removePublicIds === 'string') {
      try {
        const parsed = JSON.parse(req.body.removePublicIds);
        removePublicIds = Array.isArray(parsed)
          ? parsed
          : [req.body.removePublicIds];
      } catch {
        removePublicIds = req.body.removePublicIds
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }
  }

  const remainingImages = item.images.filter(
    (img) => !removePublicIds.includes(img.publicId)
  );
  const newFiles = req.files || [];

  if (remainingImages.length + newFiles.length > 5) {
    throw new ApiError(400, 'Maximum of 5 images allowed per item report');
  }

  let uploadedImages = [];
  if (newFiles.length > 0) {
    uploadedImages = await uploadManyToCloudinary(newFiles, 'items');
  }

  item.images = [
    ...remainingImages,
    ...uploadedImages.map((img) => ({ url: img.url, publicId: img.publicId })),
  ];

  try {
    await item.save();
  } catch (err) {
    if (uploadedImages.length > 0) {
      await Promise.allSettled(
        uploadedImages.map((img) => deleteFromCloudinary(img.publicId))
      );
    }
    throw err;
  }

  if (removePublicIds.length > 0) {
    await Promise.allSettled(
      removePublicIds.map((publicId) => deleteFromCloudinary(publicId))
    );
  }

  await item.populate('reportedBy', 'name email role department campusId');

  res.json({
    success: true,
    message: 'Item report updated successfully',
    data: { item },
  });
});

/**
 * PATCH /api/items/:id/status
 * Update item status (e.g. open -> resolved) by reporter or admin.
 */
const updateItemStatus = asyncHandler(async (req, res) => {
  const { status } = req.body;
  if (!status || !ITEM_STATUSES.includes(status) || status === 'removed') {
    throw new ApiError(
      400,
      'Valid status is required (open, claim_pending, claimed, resolved)'
    );
  }

  const item = await Item.findById(req.params.id);
  if (!item) {
    throw new ApiError(404, 'Item report not found');
  }

  const isOwner = item.reportedBy.equals(req.user._id);
  const isAdmin = req.user.role === 'admin';
  if (!isOwner && !isAdmin) {
    throw new ApiError(403, 'You are not authorized to update this report status');
  }

  if (item.moderation?.isRemoved && !isAdmin) {
    throw new ApiError(400, 'Cannot change status of a removed listing');
  }

  item.status = status;
  await item.save();

  res.json({
    success: true,
    message: 'Item status updated successfully',
    data: { item },
  });
});

/**
 * DELETE /api/items/:id
 * Delete an item report (owner or admin) along with its Cloudinary images and claims.
 */
const deleteItem = asyncHandler(async (req, res) => {
  const item = await Item.findById(req.params.id);
  if (!item) {
    throw new ApiError(404, 'Item report not found');
  }

  const isOwner = item.reportedBy.equals(req.user._id);
  const isAdmin = req.user.role === 'admin';
  if (!isOwner && !isAdmin) {
    throw new ApiError(403, 'You are not authorized to delete this report');
  }

  const claims = await Claim.find({ item: item._id });
  const publicIdsToDelete = [
    ...item.images.map((img) => img.publicId),
    ...claims.flatMap((c) => c.proofImages.map((img) => img.publicId)),
  ].filter(Boolean);

  await Promise.all([
    Claim.deleteMany({ item: item._id }),
    Item.deleteOne({ _id: item._id }),
  ]);

  if (publicIdsToDelete.length > 0) {
    await Promise.allSettled(
      publicIdsToDelete.map((publicId) => deleteFromCloudinary(publicId))
    );
  }

  res.json({
    success: true,
    message: 'Item report deleted successfully',
  });
});

module.exports = {
  createItem,
  getItems,
  getMyItems,
  getItemById,
  updateItem,
  updateItemStatus,
  deleteItem,
};
