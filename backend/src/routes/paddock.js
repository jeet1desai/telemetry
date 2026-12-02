// ==============================
//  Paddock Dashboard, Schedule, Standings, Results & News REST Routes
// ==============================
import { Router } from 'express';
import { requireCronSecret } from '../middleware/cronAuth.js';
import {
  getNewsArticleBySlugOrId,
  getNewsArticles,
  getNewsSources,
  ingestNews,
} from '../services/news.js';
import {
  getDashboardOverview,
  getPaddockRaceDetail,
  getPaddockSchedule,
  getPaddockSeasonMatrix,
  getPaddockStandings,
  getTelemetryHubSummary,
} from '../services/paddock.js';
import { syncAllPostRaceData } from '../services/sync.js';

const router = Router();

router.post('/sync', async (_req, res, next) => {
  try {
    res.json(await syncAllPostRaceData());
  } catch (err) {
    next(err);
  }
});

router.get('/dashboard/overview', async (_req, res, next) => {
  try {
    res.json(await getDashboardOverview());
  } catch (err) {
    next(err);
  }
});

router.get('/dashboard/schedules', async (req, res, next) => {
  try {
    const data = await getPaddockSchedule(req.query.season || 'current');
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/schedule', async (req, res, next) => {
  try {
    const data = await getPaddockSchedule(req.query.season || 'current');
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/dashboard/standings/:type', async (req, res, next) => {
  try {
    const data = await getPaddockStandings(req.params.type, req.query.season || 'current');
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/standings/:type', async (req, res, next) => {
  try {
    const data = await getPaddockStandings(req.params.type, req.query.season || 'current');
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/dashboard/races/:round', async (req, res, next) => {
  try {
    const race = await getPaddockRaceDetail(req.params.round, req.query.season || 'current');
    if (!race) {
      return res.status(404).json({ error: 'Race results not found' });
    }
    res.json(race);
  } catch (err) {
    next(err);
  }
});

router.get('/dashboard/gp-results', async (req, res, next) => {
  try {
    res.json(await getPaddockSeasonMatrix(req.query.season || 'current'));
  } catch (err) {
    next(err);
  }
});

router.get('/gp-results', async (req, res, next) => {
  try {
    res.json(await getPaddockSeasonMatrix(req.query.season || 'current'));
  } catch (err) {
    next(err);
  }
});

router.get('/dashboard/telemetry', async (_req, res, next) => {
  try {
    res.json(await getTelemetryHubSummary());
  } catch (err) {
    next(err);
  }
});

router.get('/news', async (req, res, next) => {
  try {
    const [feed, sources] = await Promise.all([
      getNewsArticles({
        source: req.query.source ? String(req.query.source).trim() : null,
        category: req.query.category ? String(req.query.category).trim() : null,
        q: req.query.q ? String(req.query.q).trim() : null,
        page: req.query.page,
        limit: req.query.limit,
      }),
      getNewsSources(),
    ]);
    res.json({ ...feed, sources });
  } catch (err) {
    next(err);
  }
});

router.get('/news/:slugOrId', async (req, res, next) => {
  try {
    const article = await getNewsArticleBySlugOrId(req.params.slugOrId);
    if (!article) {
      return res.status(404).json({ error: 'Article not found' });
    }
    res.json(article);
  } catch (err) {
    next(err);
  }
});

router.post('/news/ingest', async (_req, res, next) => {
  try {
    const reports = await ingestNews();
    res.json({ reports });
  } catch (err) {
    next(err);
  }
});

router.get('/cron/news', requireCronSecret, async (_req, res, next) => {
  try {
    const reports = await ingestNews();
    res.json({ reports });
  } catch (err) {
    next(err);
  }
});

export default router;
