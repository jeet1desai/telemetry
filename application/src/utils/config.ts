// ==============================
//  Environment-Backed Server, WebSocket & 3D WebView URL Resolution
// ==============================

function cleanOrigin(raw: string | undefined): string {
  return String(raw || '')
    .trim()
    .replace(/\/api\/?$/i, '')
    .replace(/\/+$/, '');
}

export function getDefaultServerOrigin(): string {
  return cleanOrigin(process.env.EXPO_PUBLIC_API_URL);
}

export function normalizeServerOrigin(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return getDefaultServerOrigin();
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return cleanOrigin(withProto);
}

export function getApiBaseUrl(serverOrigin: string): string {
  const base = normalizeServerOrigin(serverOrigin);
  return base ? `${base}/api` : '/api';
}

export function getLiveWsUrl(serverOrigin: string): string {
  const envWs = process.env.EXPO_PUBLIC_LIVE_WS_URL?.trim();
  const defaultOrigin = getDefaultServerOrigin();
  if (envWs && normalizeServerOrigin(serverOrigin) === defaultOrigin) {
    return envWs;
  }
  const clean = normalizeServerOrigin(serverOrigin);
  if (!clean) return envWs || '';
  return clean.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:') + '/ws/live';
}

export function getDefaultWebOrigin(serverOrigin: string): string {
  const envWeb = cleanOrigin(process.env.EXPO_PUBLIC_WEB_URL);
  const candidate = envWeb || normalizeServerOrigin(serverOrigin);
  if (
    candidate &&
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ) {
    try {
      const u = new URL(candidate);
      if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') {
        u.hostname = window.location.hostname;
        return cleanOrigin(u.toString());
      }
    } catch {
      /* ignore malformed URL */
    }
  }
  return candidate;
}

export function getF1LiveStaticUrl(): string {
  return String(process.env.EXPO_PUBLIC_F1_LIVE_STATIC_URL || '')
    .trim()
    .replace(/\/+$/, '');
}
