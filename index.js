/**
 * THE TDC — Hostinger & Production Node.js Server Entry Point
 */
import app from './api/src/app.js';
import { env } from './api/src/config/env.js';
import { initCrm } from './api/src/startup.js';

const PORT = process.env.PORT || env.PORT || 5000;

const server = app.listen(PORT, () => {
  console.log(`[THE TDC] Server running on port ${PORT}`);
});

// No top-level await in this file: Hostinger loads the entry file with require(),
// which cannot load a module that uses top-level await (ERR_REQUIRE_ASYNC_MODULE).
// The server listens first; start-up runs in the background and the readiness
// guard answers database-dependent API calls with 503 until it has finished.
initCrm();

process.on('SIGTERM', () => {
  console.log('SIGTERM received: shutting down server');
  server.close(() => process.exit(0));
});

export default app;
