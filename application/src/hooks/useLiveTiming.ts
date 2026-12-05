// ==============================
//  useLiveTiming — F1 SignalR Core WebSocket Client + HTTP Fallback
// ==============================
import { useCallback, useEffect, useRef, useState } from 'react';
import { useConfig } from '../context/ConfigContext';
import { api } from '../utils/api';
import { getLiveWsUrl } from '../utils/config';
import { mergeDelta } from '../utils/live';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function hasDriverLines(s: any): boolean {
  return Boolean(s?.TimingData?.Lines && Object.keys(s.TimingData.Lines).length > 0);
}

export function useLiveTiming(enabled = true) {
  const { serverOrigin, ready } = useConfig();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [state, setState] = useState<any>({});
  const [conn, setConn] = useState<'connecting' | 'open' | 'closed'>('connecting');
  const [feedStatus, setFeedStatus] = useState('connecting');
  const [wsUrl, setWsUrl] = useState('');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const stateRef = useRef<any>({});

  useEffect(() => {
    if (!ready || !enabled) return undefined;
    const target = getLiveWsUrl(serverOrigin);
    setWsUrl(target);

    api
      .loadLiveState(serverOrigin)
      .then((snap) => {
        if (snap?.status) setFeedStatus(snap.status);
        if (hasDriverLines(snap?.state) && !hasDriverLines(stateRef.current)) {
          stateRef.current = snap.state;
          setState(snap.state);
        }
      })
      .catch(() => {
        api
          .loadLiveStatus(serverOrigin)
          .then((s) => {
            if (s?.status) setFeedStatus(s.status);
          })
          .catch(() => {});
      });

    let ws: WebSocket | null = null;
    let retry = 0;
    let stopped = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let rafId: number | null = null;

    const scheduleRender = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          setState(stateRef.current);
        });
      }
    };

    const connect = () => {
      if (stopped) return;
      setConn('connecting');
      try {
        ws = new WebSocket(target);
      } catch {
        setConn('closed');
        return;
      }

      ws.onopen = () => {
        retry = 0;
        setConn('open');
      };

      ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.type === 'snapshot') {
          if (hasDriverLines(msg.state) || !hasDriverLines(stateRef.current)) {
            stateRef.current = msg.state || {};
            scheduleRender();
          }
          if (msg.status) setFeedStatus(msg.status);
        } else if (msg.type === 'batch' && Array.isArray(msg.deltas)) {
          let next = stateRef.current;
          for (const [topic, data] of msg.deltas) {
            next = { ...next, [topic]: mergeDelta(next[topic], data) };
          }
          stateRef.current = next;
          scheduleRender();
        } else if (msg.type === 'status') {
          setFeedStatus(msg.status || 'connecting');
        }
      };

      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          /* ignore */
        }
      };

      ws.onclose = () => {
        if (stopped) return;
        setConn('closed');
        const delay = Math.min(8000, 500 * 2 ** retry++);
        retryTimer = setTimeout(connect, delay);
      };
    };

    const pollTimer = setInterval(() => {
      if (stopped) return;
      if (!ws || ws.readyState !== WebSocket.OPEN || !hasDriverLines(stateRef.current)) {
        api
          .loadLiveState(serverOrigin)
          .then((snap) => {
            if (snap?.status) setFeedStatus(snap.status);
            if (hasDriverLines(snap?.state)) {
              stateRef.current = snap.state;
              scheduleRender();
            }
          })
          .catch(() => {});
      }
    }, 3500);

    connect();

    return () => {
      stopped = true;
      if (retryTimer) clearTimeout(retryTimer);
      clearInterval(pollTimer);
      if (rafId !== null) cancelAnimationFrame(rafId);
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
    };
  }, [serverOrigin, ready, enabled]);

  const reconnect = useCallback(async () => {
    return api.reconnectLive(serverOrigin);
  }, [serverOrigin]);

  return { state, conn, feedStatus, url: wsUrl, reconnect };
}
