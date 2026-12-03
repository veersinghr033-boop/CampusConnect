const { Claim } = require('../models/Claim');
const { Item } = require('../models/Item');
const { ApiError, asyncHandler } = require('../middleware/errorHandler');
const {
  uploadManyToCloudinary,
  deleteFromCloudinary,
} = require('../config/cloudinary');

/**
 * POST /api/claims  OR  POST /api/items/:itemId/claims
 * Submit a claim for a reported item with proof description and optional proof images.
 */
const createClaim = asyncHandler(async (req, res) => {
  const itemId = req.params.itemId || req.body.itemId;
  const { proofDescription, contactPhone } = req.body;

  if (!itemId) {
    throw new ApiError(400, 'itemId is required');
  }
  if (!proofDescription) {
    throw new ApiError(400, 'proofDescription is required to submit a claim');
  }

  const item = await Item.findById(itemId);
  if (!item || item.moderation?.isRemoved || item.status === 'removed') {
    throw new ApiError(404, 'Item report not found');
  }

  if (['claimed', 'resolved'].includes(item.status)) {
    throw new ApiError(
      400,
      `This item is already marked as ${item.status} and cannot accept new claims`
    );
  }

  if (item.reportedBy.equals(req.user._id)) {
    throw new ApiError(400, 'You cannot submit a claim on your own item report');
  }

  const existingPending = await Claim.findOne({
    item: item._id,
    claimant: req.user._id,
    status: 'pending',
  });
  if (existingPending) {
    throw new ApiError(
      409,
      'You already have a pending claim for this item'
    );
  }

  let uploadedProofImages = [];
  if (req.files && req.files.length > 0) {
    uploadedProofImages = await uploadManyToCloudinary(req.files, 'claims');
  }

  try {
    const claim = await Claim.create({
      item: item._id,
      claimant: req.user._id,
      proofDescription,
      contactPhone: contactPhone || req.user.phone || '',
      proofImages: uploadedProofImages.map((img) => ({
        url: img.url,
        publicId: img.publicId,
      })),
    });

    if (item.status === 'open') {
      item.status = 'claim_pending';
      await item.save();
    }

    await claim.populate([
      {
        path: 'item',
        select: 'itemName reportType category location date status images',
      },
      {
        path: 'claimant',
        select: 'name email role department campusId',
      },
    ]);

    res.status(201).json({
      success: true,
      message: 'Claim submitted successfully and awaiting verification',
      data: { claim },
    });
  } catch (err) {
    if (uploadedProofImages.length > 0) {
      await Promise.allSettled(
        uploadedProofImages.map((img) => deleteFromCloudinary(img.publicId))
      );
    }
    throw err;
  }
});

/**
 * GET /api/claims/my
 * Track claims submitted by the authenticated user.
 */
const getMyClaims = asyncHandler(async (req, res) => {
  const filter = { claimant: req.user._id };
  if (req.query.status) {
    filter.status = String(req.query.status).toLowerCase();
  }

  const claims = await Claim.find(filter)
    .populate({
      path: 'item',
      select: 'itemName reportType category location date status images reportedBy',
      populate: { path: 'reportedBy', select: 'name email role department' },
    })
    .populate('reviewedBy', 'name email role')
    .sort({ createdAt: -1 });

  res.json({
    success: true,
    data: { claims },
  });
});

/**
 * GET /api/items/:itemId/claims
 * View claims on a specific item (allowed for item reporter or admin).
 */
const getItemClaims = asyncHandler(async (req, res) => {
  const item = await Item.findById(req.params.itemId);
  if (!item) {
    throw new ApiError(404, 'Item report not found');
  }

  const isOwner = item.reportedBy.equals(req.user._id);
  const isAdmin = req.user.role === 'admin';
  if (!isOwner && !isAdmin) {
    throw new ApiError(403, 'You are not authorized to view claims for this item');
  }

  const claims = await Claim.find({ item: item._id })
    .populate('claimant', 'name email role department campusId phone')
    .populate('reviewedBy', 'name email')
    .sort({ createdAt: -1 });

  res.json({
    success: true,
    data: { claims },
  });
});

/**
 * PATCH /api/claims/:id/withdraw
 * Withdraw a pending claim submitted by the current user.
 */
const withdrawClaim = asyncHandler(async (req, res) => {
  const claim = await Claim.findById(req.params.id);
  if (!claim) {
    throw new ApiError(404, 'Claim not found');
  }

  if (!claim.claimant.equals(req.user._id)) {
    throw new ApiError(403, 'You can only withdraw your own claims');
  }

  if (claim.status !== 'pending') {
    throw new ApiError(
      400,
      `Cannot withdraw a claim that is already ${claim.status}`
    );
  }

  claim.status = 'withdrawn';
  await claim.save();

  const remainingPending = await Claim.countDocuments({
    item: claim.item,
    status: 'pending',
  });

  if (remainingPending === 0) {
    await Item.updateOne(
      { _id: claim.item, status: 'claim_pending' },
      { $set: { status: 'open' } }
    );
  }

  res.json({
    success: true,
    message: 'Claim withdrawn successfully',
    data: { claim },
  });
});

module.exports = {
  createClaim,
  getMyClaims,
  getItemClaims,
  withdrawClaim,
};
