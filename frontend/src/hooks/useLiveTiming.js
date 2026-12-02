// ==============================
//  useLiveTiming — Ongoing F1 SignalR Core WebSocket Client with rAF Batching
// ==============================
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadLiveState, loadLiveStatus, mergeDelta, reconnectLive } from '../utils/live.js';

function hasDriverLines(s) {
  return Boolean(s?.TimingData?.Lines && Object.keys(s.TimingData.Lines).length > 0);
}

function getWsUrl() {
  if (import.meta.env.VITE_LIVE_WS_URL) {
    return import.meta.env.VITE_LIVE_WS_URL;
  }
  const { protocol, hostname, port, host } = window.location;
  // Local Vite dev/preview servers proxy REST reliably, whereas preview WS proxy can drop;
  // connect directly to Apex backend port 4000 locally and use same-origin /ws/live in prod.
  if (
    protocol === 'http:' &&
    (hostname === 'localhost' || hostname === '127.0.0.1') &&
    port !== '4000'
  ) {
    return `ws://${hostname}:4000/ws/live`;
  }
  const wsProto = protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProto}//${host}/ws/live`;
}

export function useLiveTiming() {
  const [state, setState] = useState({});
  const [conn, setConn] = useState('connecting'); // 'connecting' | 'open' | 'closed'
  const [feedStatus, setFeedStatus] = useState('connecting');
  const [url, setUrl] = useState('');

  const stateRef = useRef({});

  useEffect(() => {
    const target = getWsUrl();
    setUrl(target);

    loadLiveState()
      .then((snap) => {
        if (snap?.status) setFeedStatus(snap.status);
        if (hasDriverLines(snap?.state) && !hasDriverLines(stateRef.current)) {
          stateRef.current = snap.state;
          setState(snap.state);
        }
      })
      .catch(() => {
        loadLiveStatus()
          .then((s) => {
            if (s?.status) setFeedStatus(s.status);
          })
          .catch(() => {});
      });

    let ws;
    let retry = 0;
    let stopped = false;
    let timer;
    let pollTimer;
    let raf = 0;

    const scheduleRender = () => {
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0;
          setState(stateRef.current);
        });
      }
    };

    const connect = () => {
      if (stopped) return;
      setConn('connecting');
      ws = new WebSocket(target);

      ws.onopen = () => {
        retry = 0;
        setConn('open');
      };

      ws.onmessage = (ev) => {
        let m;
        try {
          m = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (m.type === 'snapshot') {
          if (hasDriverLines(m.state) || !hasDriverLines(stateRef.current)) {
            stateRef.current = m.state || {};
            scheduleRender();
          }
          if (m.status) setFeedStatus(m.status);
        } else if (m.type === 'batch' && Array.isArray(m.deltas)) {
          let next = stateRef.current;
          for (const [topic, data] of m.deltas) {
            next = { ...next, [topic]: mergeDelta(next[topic], data) };
          }
          stateRef.current = next;
          scheduleRender();
        } else if (m.type === 'status') {
          setFeedStatus(m.status || 'connecting');
        }
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      };

      ws.onclose = () => {
        if (stopped) return;
        setConn('closed');
        const delay = Math.min(8_000, 500 * 2 ** retry++);
        timer = setTimeout(connect, delay);
      };
    };

    // Fallback HTTP state sync while WebSocket is reconnecting or SignalR has not pushed lines yet
    pollTimer = setInterval(() => {
      if (stopped) return;
      if (!ws || ws.readyState !== WebSocket.OPEN || !hasDriverLines(stateRef.current)) {
        loadLiveState()
          .then((snap) => {
            if (snap?.status) setFeedStatus(snap.status);
            if (hasDriverLines(snap?.state)) {
              stateRef.current = snap.state;
              scheduleRender();
            }
          })
          .catch(() => {});
      }
    }, 3000);

    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(pollTimer);
      if (raf) cancelAnimationFrame(raf);
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
    };
  }, []);

  const reconnect = useCallback(async () => {
    const res = await reconnectLive();
    if (res?.status) setFeedStatus(res.status);
    return res;
  }, []);

  return { state, conn, feedStatus, url, reconnect };
}
