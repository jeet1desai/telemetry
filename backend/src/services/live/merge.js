// ==============================
//  F1 Live Timing Delta Deep-Merge Helpers
// ==============================

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

const isIndexed = (o) => {
  const keys = Object.keys(o);
  return keys.length > 0 && keys.every((k) => /^\d+$/.test(k));
};

/** Deep-merge partial delta updates (arrays may arrive as index-keyed objects). */
export function mergeDelta(target, delta) {
  if (Array.isArray(target) && isObj(delta) && isIndexed(delta)) {
    const out = target.slice();
    for (const k of Object.keys(delta)) {
      out[Number(k)] = mergeDelta(out[Number(k)], delta[k]);
    }
    return out;
  }
  if (isObj(delta)) {
    const base = isObj(target) ? target : {};
    const out = { ...base };
    for (const k of Object.keys(delta)) {
      out[k] = mergeDelta(base[k], delta[k]);
    }
    return out;
  }
  return delta;
}

/** Normalize either array or index-keyed object ({ "0": ... }) into an array. */
export function asList(v) {
  if (Array.isArray(v)) return v;
  if (isObj(v)) {
    return Object.keys(v)
      .filter((k) => /^\d+$/.test(k))
      .sort((a, b) => Number(a) - Number(b))
      .map((k) => v[k]);
  }
  return [];
}
