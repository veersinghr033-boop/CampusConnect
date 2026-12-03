const express = require('express');
const {
  getDashboardStats,
  getAllReports,
  getAllClaims,
  reviewClaim,
  removeInappropriateItem,
  restoreItem,
  permanentlyDeleteItem,
  getUsers,
  updateUser,
} = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(protect, authorize('admin'));

router.get('/stats', getDashboardStats);

router.get('/items', getAllReports);
router.patch('/items/:id/remove', removeInappropriateItem);
router.patch('/items/:id/restore', restoreItem);
router.delete('/items/:id', permanentlyDeleteItem);

router.get('/claims', getAllClaims);
router.patch('/claims/:id/review', reviewClaim);

router.get('/users', getUsers);
router.patch('/users/:id', updateUser);

module.exports = router;
