import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { createApp } from './app.js';

async function start() {
  await connectDatabase();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(
        `BorrowBox API listening on port ${env.port} (${env.isProduction ? 'production' : 'development'})`
    );
  });

  server.on('error', (error) => {
    console.error('HTTP server error:', error.message);
    process.exitCode = 1;
    void shutdown('SERVER_ERROR');
  });

  let shuttingDown = false;

  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log(`${signal} received, shutting down`);

    const forceExit = setTimeout(() => {
      console.error('Shutdown timed out. Forcing process exit.');
      process.exit(1);
    }, 10000);

    forceExit.unref();

    try {
      await new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });

      await disconnectDatabase();
      console.log('BorrowBox server shut down cleanly');
    } catch (error) {
      console.error('Error during shutdown:', error.message);
      process.exitCode = 1;

      try {
        await disconnectDatabase();
      } catch (dbError) {
        console.error('Database disconnect failed:', dbError.message);
      }
    } finally {
      clearTimeout(forceExit);
      process.exit();
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

start().catch((error) => {
  console.error('Failed to start server:', error.message);
  process.exit(1);
});