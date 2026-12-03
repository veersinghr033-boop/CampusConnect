const multer = require('multer');
const { ApiError } = require('./errorHandler');

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB

const storage = multer.memoryStorage();

function imageFileFilter(_req, file, cb) {
  if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
    return cb(
      new ApiError(
        400,
        'Only image files (JPEG, PNG, WEBP, GIF) are allowed'
      )
    );
  }
  return cb(null, true);
}

const upload = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
});

const uploadItemImages = upload.array('images', 5);
const uploadProofImages = upload.array('proofImages', 3);
const uploadAvatar = upload.single('avatar');

module.exports = {
  upload,
  uploadItemImages,
  uploadProofImages,
  uploadAvatar,
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
};
