import app from './src/app.js';
import { env } from './src/config/env.js';
import { initCrm } from './src/startup.js';

const PORT = process.env.PORT || env.PORT || 5000;

const server = app.listen(PORT, () => {
  console.log(`[The Drive Clinic API] running on http://localhost:${PORT} in ${env.NODE_ENV} mode`);
});

// No top-level await in this file: Hostinger loads the entry file with require(),
// which cannot load a module that uses top-level await (ERR_REQUIRE_ASYNC_MODULE).
// The server listens first; start-up runs in the background and the readiness
// guard answers database-dependent API calls with 503 until it has finished.
initCrm();

process.on('SIGTERM', () => {
  console.log('SIGTERM signal received: closing HTTP server');
  server.close(() => {
    console.log('HTTP server closed');
  });
});
