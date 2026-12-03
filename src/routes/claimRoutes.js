const express = require('express');
const {
  createClaim,
  getMyClaims,
  withdrawClaim,
} = require('../controllers/claimController');
const { protect } = require('../middleware/auth');
const { uploadProofImages } = require('../middleware/upload');

const router = express.Router();

router.use(protect);

router.get('/my', getMyClaims);
router.post('/', uploadProofImages, createClaim);
router.patch('/:id/withdraw', withdrawClaim);

module.exports = router;
