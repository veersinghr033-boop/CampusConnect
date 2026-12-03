const http = require('http');
const app = require('./src/app');
const { env } = require('./src/config/env');
const { connectDB, disconnectDB } = require('./src/config/db');

let server;

async function startServer() {
    try {
        await connectDB();
        console.log('Connected to MongoDB');

        server = http.createServer(app);
        server.listen(env.port, () => {
            console.log(`CampusConnect backend listening on port ${env.port} (${env.nodeEnv})`);
        });
    } catch (err) {
        console.error('Failed to start CampusConnect server:', err.message);
        process.exit(1);
    }
}

async function shutdown(signal) {
    console.log(`\nReceived ${signal}. Shutting down gracefully...`);
    if (server) {
        await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
    process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();
