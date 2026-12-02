// ==============================
//  Formula 1 SignalR Core Live Timing Client (livetiming.formula1.com/signalrcore)
// ==============================
import { inflateRawSync } from 'node:zlib';
import WebSocket from 'ws';
import { logInfo, logWarn } from '../../../utils/logger.js';

const HOST = 'livetiming.formula1.com';
const RECORD_SEP = '\x1e';

const TOPICS = [
  'Heartbeat',
  'SessionInfo',
  'SessionData',
  'SessionStatus',
  'TrackStatus',
  'LapCount',
  'ExtrapolatedClock',
  'WeatherData',
  'DriverList',
  'TimingData',
  'TimingStats',
  'TimingAppData',
  'RaceControlMessages',
  'TeamRadio',
];

export function decodeZ(b64) {
  return JSON.parse(inflateRawSync(Buffer.from(b64, 'base64')).toString('utf8'));
}

function normalise(name, data) {
  if (name.endsWith('.z') && typeof data === 'string') {
    return [name.slice(0, -2), decodeZ(data)];
  }
  return [name, data];
}

async function negotiateCore() {
  let lastErr;
  for (let i = 0; i < 2; i += 1) {
    try {
      const res = await fetch(`https://${HOST}/signalrcore/negotiate?negotiateVersion=1`, {
        method: 'POST',
        headers: { 'user-agent': 'BestHTTP' },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) throw new Error(`negotiate failed: HTTP ${res.status}`);
      // Preserve AWSALB stickiness cookies so the WebSocket connects to the same SignalR Core backend
      const cookies =
        typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
      const cookie = cookies.map((c) => c.split(';')[0]).join('; ');
      const body = await res.json();
      return { token: body.connectionToken, cookie };
    } catch (err) {
      lastErr = err;
      if (i === 0) await new Promise((r) => setTimeout(r, 400));
    }
  }
  throw lastErr;
}

export function createSignalR() {
  let ws;
  let stopped = false;
  let retry = 0;
  let retryTimer;
  let pingTimer;
  let snapshotTimer;

  return {
    name: 'live',
    start(emit, onStatus) {
      const clearTimers = () => {
        clearTimeout(retryTimer);
        clearTimeout(snapshotTimer);
        clearInterval(pingTimer);
      };

      const schedule = () => {
        if (stopped) return;
        const delay = Math.min(6_000, 1000 * 2 ** retry++);
        retryTimer = setTimeout(connect, delay);
      };

      const connect = async () => {
        if (stopped) return;
        clearTimeout(snapshotTimer);
        onStatus('connecting');
        try {
          const { token, cookie } = await negotiateCore();
          if (stopped) return;

          const url = `wss://${HOST}/signalrcore?id=${encodeURIComponent(token)}`;
          ws = new WebSocket(url, { headers: { 'user-agent': 'BestHTTP', cookie } });

          let rxBuf = '';
          let subscribed = false;
          let gotSnapshot = false;

          snapshotTimer = setTimeout(() => {
            if (!stopped && !gotSnapshot) {
              logWarn('signalr', 'Subscribe snapshot timeout (12s), reconnecting');
              try {
                ws?.terminate();
              } catch {
                /* ignore */
              }
            }
          }, 12_000);

          ws.on('open', () => {
            retry = 0;
            ws.send(JSON.stringify({ protocol: 'json', version: 1 }) + RECORD_SEP);
            clearInterval(pingTimer);
            pingTimer = setInterval(() => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(`{"type":6}${RECORD_SEP}`);
              }
            }, 15_000);
          });

          ws.on('message', (chunk) => {
            rxBuf += chunk.toString();
            const records = rxBuf.split(RECORD_SEP);
            rxBuf = records.pop() ?? '';

            for (const rec of records) {
              if (!rec.trim()) continue;
              let msg;
              try {
                msg = JSON.parse(rec);
              } catch {
                continue;
              }

              // SignalR Core server handshake confirmation ({})
              if (!subscribed) {
                if (msg.error) {
                  logWarn('signalr', `Handshake error: ${msg.error}`);
                  onStatus(`error: ${msg.error}`);
                  ws.close();
                  return;
                }
                subscribed = true;
                ws.send(
                  JSON.stringify({
                    type: 1,
                    invocationId: '1',
                    target: 'Subscribe',
                    arguments: [TOPICS],
                  }) + RECORD_SEP
                );
                continue;
              }

              if (msg.type === 6) {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(`{"type":6}${RECORD_SEP}`);
                }
              } else if (msg.type === 3 && msg.error) {
                logWarn('signalr', `Subscribe error: ${msg.error}`);
                onStatus(`error: ${msg.error}`);
                ws.close();
              } else if (msg.type === 3 && msg.result && typeof msg.result === 'object') {
                gotSnapshot = true;
                clearTimeout(snapshotTimer);
                const snap = {};
                for (const [k, v] of Object.entries(msg.result)) {
                  try {
                    const [topic, data] = normalise(k, v);
                    snap[topic] = data;
                  } catch {
                    /* skip malformed topic */
                  }
                }
                const info = snap.SessionInfo;
                if (info?.Meeting?.Name) {
                  logInfo(
                    'signalr',
                    `Connected (${info.Meeting.Name} · ${info.Name || info.Type || 'Live'})`
                  );
                }
                emit('__snapshot__', snap);
                onStatus('connected');
              } else if (msg.type === 1 && msg.target === 'feed' && Array.isArray(msg.arguments)) {
                try {
                  const [topic, data] = normalise(String(msg.arguments[0]), msg.arguments[1]);
                  emit(topic, data);
                } catch {
                  /* skip malformed delta */
                }
              } else if (msg.type === 7 && msg.error) {
                onStatus(`error: ${msg.error}`);
              }
            }
          });

          ws.on('error', (e) => {
            clearTimeout(snapshotTimer);
            logWarn('signalr', 'WebSocket stream error', e);
            if (!stopped) onStatus(`error: ${e.message}`);
          });

          ws.on('close', () => {
            clearTimeout(snapshotTimer);
            clearInterval(pingTimer);
            if (stopped) return;
            onStatus('reconnecting');
            schedule();
          });
        } catch (err) {
          clearTimeout(snapshotTimer);
          logWarn('signalr', 'Connection/negotiate failed', err);
          if (!stopped) {
            onStatus(`error: ${err.message}`);
            schedule();
          }
        }
      };

      connect();
      return clearTimers;
    },
    stop() {
      stopped = true;
      clearTimeout(retryTimer);
      clearTimeout(snapshotTimer);
      clearInterval(pingTimer);
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
    },
  };
}
