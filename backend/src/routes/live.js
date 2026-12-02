// ==============================
//  Live Timing REST Status & Reconnect Endpoints (/api/live/*)
// ==============================
import { Router } from 'express';
import { liveHub } from '../services/live/hub.js';

const router = Router();

router.get('/live/status', (_req, res) => {
  res.json(liveHub.getStatus());
});

router.get('/live/state', (_req, res) => {
  res.json(liveHub.getSnapshot());
});

router.post('/live/reconnect', (_req, res) => {
  res.json(liveHub.reconnect());
});

export default router;
