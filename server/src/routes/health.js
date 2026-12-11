import { Router } from 'express';
import { isDatabaseReady } from '../config/db.js';

const router = Router();

router.get('/', (_req, res) => {
  const database = isDatabaseReady();
  res.status(database ? 200 : 503).json({
    success: database,
    status: database ? 'ok' : 'database_unavailable',
    uptimeSeconds: Math.round(process.uptime()),
  });
});

export default router;
