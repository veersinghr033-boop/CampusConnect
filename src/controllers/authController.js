const { User } = require('../models/User');
const { signToken } = require('../middleware/auth');
const { ApiError, asyncHandler } = require('../middleware/errorHandler');
const {
  uploadBufferToCloudinary,
  deleteFromCloudinary,
} = require('../config/cloudinary');

const SELF_REGISTER_ROLES = new Set(['student', 'faculty']);

/**
 * POST /api/auth/register
 * Register a student or faculty account.
 */
const register = asyncHandler(async (req, res) => {
  const { name, email, password, role, campusId, department, phone } = req.body;

  if (!name || !email || !password) {
    throw new ApiError(400, 'Name, email, and password are required');
  }

  const normalizedRole = role ? String(role).toLowerCase() : 'student';
  if (!SELF_REGISTER_ROLES.has(normalizedRole)) {
    throw new ApiError(
      400,
      'Self-registration is only allowed for student or faculty roles'
    );
  }

  const existing = await User.findOne({ email: String(email).toLowerCase().trim() });
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists');
  }

  const user = await User.create({
    name,
    email,
    password,
    role: normalizedRole,
    campusId,
    department,
    phone,
  });

  const token = signToken(user);

  res.status(201).json({
    success: true,
    message: 'Account registered successfully',
    data: {
      user,
      token,
    },
  });
});

/**
 * POST /api/auth/login
 * Authenticate user and issue JWT.
 */
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    throw new ApiError(400, 'Email and password are required');
  }

  const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select(
    '+password'
  );

  if (!user || !(await user.comparePassword(password))) {
    throw new ApiError(401, 'Invalid email or password');
  }

  if (!user.isActive) {
    throw new ApiError(
      403,
      'Your account has been deactivated. Please contact an administrator.'
    );
  }

  const token = signToken(user);

  res.json({
    success: true,
    message: 'Login successful',
    data: {
      user: user.toJSON(),
      token,
    },
  });
});

/**
 * GET /api/auth/me
 * Return the authenticated user's profile.
 */
const getMe = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: { user: req.user },
  });
});

/**
 * PATCH /api/auth/me
 * Update current user's profile details and optional avatar.
 */
const updateProfile = asyncHandler(async (req, res) => {
  const { name, campusId, department, phone } = req.body;
  const user = await User.findById(req.user._id);

  if (!user) {
    throw new ApiError(404, 'User not found');
  }

  if (name !== undefined) user.name = name;
  if (campusId !== undefined) user.campusId = campusId;
  if (department !== undefined) user.department = department;
  if (phone !== undefined) user.phone = phone;

  let uploadedAvatar = null;
  if (req.file) {
    uploadedAvatar = await uploadBufferToCloudinary(req.file.buffer, {
      folder: 'campusconnect/avatars',
    });
    const previousPublicId = user.avatar?.publicId;
    user.avatar = {
      url: uploadedAvatar.url,
      publicId: uploadedAvatar.publicId,
    };
    if (previousPublicId) {
      await deleteFromCloudinary(previousPublicId).catch(() => {});
    }
  }

  try {
    await user.save();
  } catch (err) {
    if (uploadedAvatar?.publicId) {
      await deleteFromCloudinary(uploadedAvatar.publicId).catch(() => {});
    }
    throw err;
  }

  res.json({
    success: true,
    message: 'Profile updated successfully',
    data: { user },
  });
});

module.exports = {
  register,
  login,
  getMe,
  updateProfile,
};
