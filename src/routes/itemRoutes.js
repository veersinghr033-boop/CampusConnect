const express = require('express');
const {
  createItem,
  getItems,
  getMyItems,
  getItemById,
  updateItem,
  updateItemStatus,
  deleteItem,
} = require('../controllers/itemController');
const { createClaim, getItemClaims } = require('../controllers/claimController');
const { protect, optionalAuth } = require('../middleware/auth');
const { uploadItemImages, uploadProofImages } = require('../middleware/upload');

const router = express.Router();

router.get('/', optionalAuth, getItems);
router.get('/my', protect, getMyItems);
router.post('/', protect, uploadItemImages, createItem);

router.get('/:id', optionalAuth, getItemById);
router.patch('/:id', protect, uploadItemImages, updateItem);
router.patch('/:id/status', protect, updateItemStatus);
router.delete('/:id', protect, deleteItem);

// Nested claim endpoints on an item
router.post('/:itemId/claims', protect, uploadProofImages, createClaim);
router.get('/:itemId/claims', protect, getItemClaims);

module.exports = router;
