const mongoose = require('mongoose');

const CLAIM_STATUSES = ['pending', 'approved', 'rejected', 'withdrawn'];

const proofImageSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, required: true },
  },
  { _id: false }
);

const claimSchema = new mongoose.Schema(
  {
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Item',
      required: [true, 'Item reference is required'],
      index: true,
    },
    claimant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Claimant reference is required'],
      index: true,
    },
    proofDescription: {
      type: String,
      required: [true, 'Proof description is required'],
      trim: true,
      minlength: [10, 'Please provide at least 10 characters describing proof of ownership'],
      maxlength: [1500, 'Proof description cannot exceed 1500 characters'],
    },
    proofImages: {
      type: [proofImageSchema],
      default: [],
      validate: {
        validator: (arr) => arr.length <= 3,
        message: 'Maximum of 3 proof images allowed per claim',
      },
    },
    contactPhone: {
      type: String,
      trim: true,
      maxlength: [30, 'Contact phone cannot exceed 30 characters'],
    },
    status: {
      type: String,
      enum: {
        values: CLAIM_STATUSES,
        message: 'Invalid claim status',
      },
      default: 'pending',
      index: true,
    },
    adminNotes: {
      type: String,
      trim: true,
      maxlength: [1000, 'Admin notes cannot exceed 1000 characters'],
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    reviewedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Prevent duplicate pending claims by the same user for the same item
claimSchema.index(
  { item: 1, claimant: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'pending' },
  }
);

const Claim = mongoose.model('Claim', claimSchema);

module.exports = { Claim, CLAIM_STATUSES };
