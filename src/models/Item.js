const mongoose = require('mongoose');

const REPORT_TYPES = ['lost', 'found'];
const ITEM_CATEGORIES = [
  'electronics',
  'documents',
  'accessories',
  'books',
  'clothing',
  'keys',
  'bags',
  'wallets',
  'other',
];
const ITEM_STATUSES = ['open', 'claim_pending', 'claimed', 'resolved', 'removed'];

const imageSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, required: true },
  },
  { _id: false }
);

const itemSchema = new mongoose.Schema(
  {
    reportType: {
      type: String,
      enum: {
        values: REPORT_TYPES,
        message: 'reportType must be either lost or found',
      },
      required: [true, 'Report type (lost or found) is required'],
    },
    itemName: {
      type: String,
      required: [true, 'Item name is required'],
      trim: true,
      minlength: [2, 'Item name must be at least 2 characters'],
      maxlength: [150, 'Item name cannot exceed 150 characters'],
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      minlength: [5, 'Description must be at least 5 characters'],
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
    },
    category: {
      type: String,
      enum: {
        values: ITEM_CATEGORIES,
        message: 'Invalid item category',
      },
      default: 'other',
    },
    location: {
      type: String,
      required: [true, 'Campus location is required'],
      trim: true,
      maxlength: [200, 'Location cannot exceed 200 characters'],
    },
    date: {
      type: Date,
      required: [true, 'Date lost/found is required'],
    },
    images: {
      type: [imageSchema],
      default: [],
      validate: {
        validator: (arr) => arr.length <= 5,
        message: 'Maximum of 5 images allowed per item report',
      },
    },
    status: {
      type: String,
      enum: {
        values: ITEM_STATUSES,
        message: 'Invalid item status',
      },
      default: 'open',
    },
    contactInfo: {
      type: String,
      trim: true,
      maxlength: [200, 'Contact info cannot exceed 200 characters'],
    },
    pickupLocation: {
      type: String,
      trim: true,
      maxlength: [200, 'Pickup location cannot exceed 200 characters'],
    },
    reportedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    moderation: {
      isRemoved: { type: Boolean, default: false },
      removedReason: { type: String, trim: true, maxlength: 500 },
      removedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      removedAt: { type: Date },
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

itemSchema.index({
  itemName: 'text',
  description: 'text',
  location: 'text',
  category: 'text',
});
itemSchema.index({ status: 1, reportType: 1, date: -1 });
itemSchema.index({ category: 1, createdAt: -1 });

const Item = mongoose.model('Item', itemSchema);

module.exports = {
  Item,
  REPORT_TYPES,
  ITEM_CATEGORIES,
  ITEM_STATUSES,
};
