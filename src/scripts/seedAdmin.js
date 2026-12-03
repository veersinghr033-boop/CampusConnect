const { env } = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const { User } = require('../models/User');

async function seedAdmin() {
  const name = process.env.ADMIN_NAME || 'Campus Admin';
  const email = (process.env.ADMIN_EMAIL || 'admin@campus.edu').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD || 'ChangeMe123!';
  const campusId = process.env.ADMIN_CAMPUS_ID || 'ADM-001';
  const department = process.env.ADMIN_DEPARTMENT || 'Student Affairs';

  await connectDB(env.mongodbUri);

  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role !== 'admin') {
      existing.role = 'admin';
      await existing.save();
      console.log(`Updated existing user ${email} to admin role.`);
    } else {
      console.log(`Admin account already exists: ${email}`);
    }
    await disconnectDB();
    return;
  }

  await User.create({
    name,
    email,
    password,
    role: 'admin',
    campusId,
    department,
  });

  console.log(`Seeded admin account: ${email}`);
  await disconnectDB();
}

seedAdmin().catch(async (err) => {
  console.error('Admin seed failed:', err.message);
  await disconnectDB();
  process.exit(1);
});
