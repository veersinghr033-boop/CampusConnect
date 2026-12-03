const dns = require('node:dns');
const mongoose = require('mongoose');
const { env } = require('./env');

function ensureSrvDnsServers(uri) {
  if (!uri.startsWith('mongodb+srv://')) return;
  const current = dns.getServers();
  const onlyLoopback =
    current.length === 0 ||
    current.every((ip) => ip === '127.0.0.1' || ip === '::1');
  if (onlyLoopback) {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  }
}

async function connectDB(uri = env.mongodbUri) {
  if (!uri) {
    throw new Error('MONGODB_URI is required to connect to MongoDB.');
  }

  ensureSrvDnsServers(uri);
  mongoose.set('strictQuery', true);

  const conn = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
    family: 4,
  });

  return conn;
}

async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = { connectDB, disconnectDB };
