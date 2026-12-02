// ==============================
//  FIA Documents REST API Endpoints (/api/fia-docs/*)
// ==============================
import { Router } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { getFiaDocRecord, getFiaDocuments, syncFiaDocuments } from '../services/fiaDocs.js';
import { logWarn } from '../utils/logger.js';

const router = Router();

router.get('/fia-docs', async (req, res, next) => {
  try {
    const data = await getFiaDocuments({
      season: req.query.season ? Number(req.query.season) : null,
      event: req.query.event ? String(req.query.event).trim() : null,
      category: req.query.category ? String(req.query.category).trim() : null,
      q: req.query.q ? String(req.query.q).trim() : null,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.post('/fia-docs/sync', async (req, res, next) => {
  try {
    const rawSeason = req.body?.season;
    const rawEvent = req.body?.event;
    const season = rawSeason ? Number(rawSeason) : null;
    const event = rawEvent ? String(rawEvent).trim() : null;
    const report = await syncFiaDocuments({ season, event });
    res.json(report);
  } catch (err) {
    if (/FIA page HTTP|fetch|timeout/i.test(err.message)) {
      return res.status(502).json({ error: err.message });
    }
    next(err);
  }
});

router.get('/fia-docs/:id/pdf', async (req, res, next) => {
  try {
    const record = await getFiaDocRecord(req.params.id);
    if (!record) {
      return res.status(404).json({ error: 'FIA document not found' });
    }

    const headerAc = new AbortController();
    const headerTimer = setTimeout(
      () => headerAc.abort(new Error('Upstream header timeout')),
      20_000
    );
    let upstream;
    try {
      upstream = await fetch(record.url, {
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
        signal: headerAc.signal,
      });
    } catch (err) {
      logWarn('fia-pdf', `Upstream connect failed for id=${req.params.id} (${record.url})`, err);
      return res.status(502).json({ error: `Upstream FIA PDF unreachable: ${err.message}` });
    } finally {
      clearTimeout(headerTimer);
    }

    if (!upstream.ok || !upstream.body) {
      logWarn(
        'fia-pdf',
        `Upstream HTTP ${upstream.status} for id=${req.params.id} (${record.url})`
      );
      return res.status(502).json({ error: `Upstream FIA PDF error: HTTP ${upstream.status}` });
    }

    const safeName = `${record.season}_${record.event}_${record.title}`
      .replace(/[^a-z0-9._-]+/gi, '_')
      .slice(0, 120);
    const asDownload = req.query.download === '1';

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${asDownload ? 'attachment' : 'inline'}; filename="${safeName}.pdf"`
    );
    res.setHeader('Cache-Control', 'public, max-age=86400');

    const streamAc = new AbortController();
    const streamTimer = setTimeout(
      () => streamAc.abort(new Error('PDF body stream timeout (45s)')),
      45_000
    );
    res.on('close', () => {
      if (!res.writableEnded) streamAc.abort(new Error('Client disconnected mid-stream'));
    });

    try {
      await pipeline(Readable.fromWeb(upstream.body), res, { signal: streamAc.signal });
    } catch (err) {
      if (err?.name === 'AbortError' || err?.code === 'ERR_STREAM_PREMATURE_CLOSE') {
        logWarn('fia-pdf', `Stream closed early for id=${req.params.id} (${record.title})`, err);
      } else {
        logWarn('fia-pdf', `Stream pipeline failed for id=${req.params.id} (${record.url})`, err);
      }
      if (!res.headersSent) {
        res.status(504).json({ error: `PDF transfer failed: ${err.message}` });
      }
    } finally {
      clearTimeout(streamTimer);
    }
  } catch (err) {
    next(err);
  }
});

export default router;
