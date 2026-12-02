// ==============================
//  Technical Updates (FIA Car Upgrades) REST Routes
// ==============================
import { Router } from 'express';
import {
  getTechnicalUpdatesMatrix,
  syncSeasonTechnicalUpdates,
} from '../services/technicalUpdates.js';

const router = Router();

router.get('/technical-updates', async (req, res, next) => {
  try {
    const season = Number(req.query.season) || 2026;
    const category = req.query.category ? String(req.query.category).trim() : '';
    res.json(await getTechnicalUpdatesMatrix(season, { category }));
  } catch (err) {
    next(err);
  }
});

router.post('/technical-updates/sync', async (req, res, next) => {
  try {
    const season = Number(req.body?.season || req.query.season) || 2026;
    const force = Boolean(req.body?.force);
    const result = await syncSeasonTechnicalUpdates(season, { force });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
