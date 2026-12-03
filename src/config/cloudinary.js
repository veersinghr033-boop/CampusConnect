const { v2: cloudinary } = require('cloudinary');
const { env, isCloudinaryConfigured } = require('./env');

if (isCloudinaryConfigured()) {
  cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret,
    secure: true,
  });
}

function uploadBufferToCloudinary(buffer, options = {}) {
  if (!isCloudinaryConfigured()) {
    const err = new Error(
      'Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.'
    );
    err.statusCode = 500;
    return Promise.reject(err);
  }

  const folder = options.folder || env.cloudinary.folder;

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
        transformation: [{ quality: 'auto', fetch_format: 'auto' }],
        ...options,
      },
      (error, result) => {
        if (error) return reject(error);
        return resolve({
          url: result.secure_url,
          publicId: result.public_id,
          width: result.width,
          height: result.height,
          format: result.format,
        });
      }
    );

    stream.end(buffer);
  });
}

async function deleteFromCloudinary(publicId) {
  if (!publicId || !isCloudinaryConfigured()) return null;
  return cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
}

async function uploadManyToCloudinary(files = [], subfolder = 'items') {
  if (!files || files.length === 0) return [];

  const folder = `${env.cloudinary.folder}/${subfolder}`;
  const uploaded = [];

  try {
    for (const file of files) {
      const result = await uploadBufferToCloudinary(file.buffer, { folder });
      uploaded.push(result);
    }
    return uploaded;
  } catch (err) {
    await Promise.allSettled(
      uploaded.map((img) => deleteFromCloudinary(img.publicId))
    );
    throw err;
  }
}

module.exports = {
  cloudinary,
  uploadBufferToCloudinary,
  uploadManyToCloudinary,
  deleteFromCloudinary,
};
