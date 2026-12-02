// ==============================
//  Live Timing WebSocket Hub (Ongoing F1 SignalR Core Relay)
// ==============================
import { WebSocket, WebSocketServer } from 'ws';
import { pool } from '../../db/pool.js';
import { mergeDelta } from './merge.js';
import { createSignalR } from './sources/signalr.js';

const LIVE_CACHE_KEY = 'live:last_snapshot';

function hasDriverLines(state) {
  return Boolean(state?.TimingData?.Lines && Object.keys(state.TimingData.Lines).length > 0);
}

class LiveHub {
  constructor() {
    this.wss = null;
    this.state = {};
    this.pending = [];
    this.status = 'connecting';
    this.source = null;
    this.flushTimer = null;
    this.hbTimer = null;
    this.lastPersistAt = 0;
  }

  attach(server) {
    if (this.wss) return;
    this.wss = new WebSocketServer({ server, path: '/ws/live' });

    this.hydrateFromCache();

    this.wss.on('connection', (ws) => {
      this.send(ws, {
        type: 'snapshot',
        source: 'live',
        status: this.status,
        state: this.state,
      });
      ws.alive = true;
      ws.on('pong', () => {
        ws.alive = true;
      });
    });

    this.flushTimer = setInterval(() => {
      if (!this.pending.length) return;
      this.broadcast({ type: 'batch', deltas: this.pending });
      this.pending = [];
    }, 250);

    this.hbTimer = setInterval(() => {
      if (!this.wss) return;
      this.wss.clients.forEach((ws) => {
        if (ws.alive === false) {
          ws.terminate();
          return;
        }
        ws.alive = false;
        ws.ping();
      });
    }, 30_000);

    this.reconnect();
  }

  send(ws, msg) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  broadcast(msg) {
    if (!this.wss) return;
    this.wss.clients.forEach((c) => this.send(c, msg));
  }

  reconnect() {
    if (this.source) {
      this.source.stop();
      this.source = null;
    }

    this.pending = [];
    this.status = 'connecting';
    this.broadcast({ type: 'status', status: this.status, source: 'live' });

    const activeSource = createSignalR();
    this.source = activeSource;

    activeSource.start(
      (topic, data) => {
        if (this.source !== activeSource) return;
        if (topic === '__snapshot__') {
          if (hasDriverLines(data) || !hasDriverLines(this.state)) {
            this.state = data || {};
            this.persistCache(true);
          }
          this.pending = [];
          this.broadcastSnapshot();
          return;
        }
        this.state[topic] = mergeDelta(this.state[topic], data);
        this.pending.push([topic, data]);
        this.persistCache(false);
      },
      (nextStatus) => {
        if (this.source !== activeSource) return;
        this.status = nextStatus;
        this.broadcast({ type: 'status', status: nextStatus, source: 'live' });
      }
    );

    return this.getStatus();
  }

  async hydrateFromCache() {
    try {
      const r = await pool.query('SELECT payload FROM paddock_cache WHERE cache_key = $1', [
        LIVE_CACHE_KEY,
      ]);
      const cached = r.rows[0]?.payload;
      if (hasDriverLines(cached) && !hasDriverLines(this.state)) {
        this.state = cached;
        this.broadcastSnapshot();
      }
    } catch {
      /* ignore before schema init */
    }
  }

  persistCache(force = false) {
    if (!hasDriverLines(this.state)) return;
    const now = Date.now();
    if (!force && now - this.lastPersistAt < 12_000) return;
    this.lastPersistAt = now;
    void pool
      .query(
        `INSERT INTO paddock_cache (cache_key, payload, fetched_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (cache_key) DO UPDATE SET
           payload = EXCLUDED.payload,
           fetched_at = NOW()`,
        [LIVE_CACHE_KEY, JSON.stringify(this.state)]
      )
      .catch(() => {});
  }

  getSnapshot() {
    return {
      source: 'live',
      status: this.status,
      state: this.state,
    };
  }

  broadcastSnapshot() {
    this.broadcast({
      type: 'snapshot',
      source: 'live',
      status: this.status,
      state: this.state,
    });
  }

  getStatus() {
    const info = this.state?.SessionInfo;
    return {
      source: 'live',
      status: this.status,
      clients: this.wss ? this.wss.clients.size : 0,
      session: info
        ? {
            name: info.Name || null,
            type: info.Type || null,
            meeting: info.Meeting?.Name || null,
            sessionStatus: this.state?.SessionStatus?.Status || info.SessionStatus || null,
          }
        : null,
    };
  }

  close() {
    clearInterval(this.flushTimer);
    clearInterval(this.hbTimer);
    if (this.source) this.source.stop();
    if (this.wss) this.wss.close();
  }
}

export const liveHub = new LiveHub();
