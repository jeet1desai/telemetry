// ==============================
//  Safe LocalStorage & Media Helpers
// ==============================

export const LS_SORT = 'f1map.sort';
export const LS_HINT = 'f1map.hintSeen';

export function lsGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function lsSet(key, val) {
  try {
    localStorage.setItem(key, val);
  } catch {
    /* noop */
  }
}

export const isMacPlatform =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
