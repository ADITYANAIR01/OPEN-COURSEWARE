// Browser mirror of cdk/lib/progress-merge.ts — identical merge rules
// (per-entry LWW, ±5s tie window broken by server srvTs, canonical-JSON
// final tiebreak, tombstones, 10KB entry cap). The browser can't import
// TypeScript, so this is a deliberate, parity-tested duplicate: keep the
// two in lockstep (tests: cdk/test/progress-merge.test.ts and
// web/assets/js/progress-merge.test.mjs run the same cases).

export const MAX_ENTRY_BYTES = 10 * 1024;
export const MAX_BODY_BYTES = 10 * 1024;
export const MAX_ENTRIES = 10_000;
export const TIE_WINDOW_MS = 5_000;
export const MAX_FUTURE_SKEW_MS = 5 * 60_000;
export const TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_KEY_LEN = 512;

export function canonicalJson(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  const parts = Object.keys(v)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(v[k])}`);
  return `{${parts.join(",")}}`;
}

const entryBytes = (e) => new TextEncoder().encode(canonicalJson(e)).length;

export function mergeEntry(a, b) {
  if (!a) return b;
  if (!b) return a;
  const dt = a.ts - b.ts;
  if (Math.abs(dt) > TIE_WINDOW_MS) return dt > 0 ? a : b;
  const ds = (a.srvTs ?? 0) - (b.srvTs ?? 0);
  if (ds !== 0) return ds > 0 ? a : b;
  return canonicalJson(a) >= canonicalJson(b) ? a : b;
}

function mergeMap(x, y) {
  const out = {};
  for (const k of Object.keys(x)) out[k] = x[k];
  for (const k of Object.keys(y)) {
    const w = mergeEntry(out[k], y[k]);
    if (w) out[k] = w;
  }
  return out;
}

export function mergeStores(a, b) {
  return {
    files: mergeMap(a.files ?? {}, b.files ?? {}),
    resources: mergeMap(a.resources ?? {}, b.resources ?? {}),
  };
}

const isPlainObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

function sanitizeFileEntry(v, now) {
  if (!isPlainObject(v)) return null;
  let ts = num(v.ts);
  if (ts === undefined || ts <= 0) return null;
  ts = Math.min(ts, now + MAX_FUTURE_SKEW_MS);
  const e = { ts };
  const t = num(v.t);
  if (t !== undefined && t >= 0) e.t = t;
  if (v.dur === null) e.dur = null;
  else {
    const d = num(v.dur);
    if (d !== undefined && d > 0) e.dur = d;
  }
  if (v.done === true) e.done = true;
  if (v.deleted === true) e.deleted = true;
  const srv = num(v.srvTs);
  if (srv !== undefined && srv > 0) e.srvTs = srv;
  return entryBytes(e) <= MAX_ENTRY_BYTES ? e : null;
}

function sanitizeResourceEntry(v, now) {
  if (!isPlainObject(v)) return null;
  let ts = num(v.ts);
  if (ts === undefined || ts <= 0) return null;
  ts = Math.min(ts, now + MAX_FUTURE_SKEW_MS);
  const e = { ts };
  if (v.done === true) e.done = true;
  if (v.deleted === true) e.deleted = true;
  const srv = num(v.srvTs);
  if (srv !== undefined && srv > 0) e.srvTs = srv;
  return entryBytes(e) <= MAX_ENTRY_BYTES ? e : null;
}

function capEntries(map) {
  const keys = Object.keys(map);
  if (keys.length <= MAX_ENTRIES) return map;
  const keep = new Set(keys.sort((x, y) => map[y].ts - map[x].ts).slice(0, MAX_ENTRIES));
  const out = {};
  for (const k of Object.keys(map)) if (keep.has(k)) out[k] = map[k];
  return out;
}

export function sanitizeStore(input, now = Date.now()) {
  const store = { files: {}, resources: {} };
  if (!isPlainObject(input)) return store;
  if (isPlainObject(input.files)) {
    for (const [k, v] of Object.entries(input.files)) {
      if (!k || k.length > MAX_KEY_LEN) continue;
      const e = sanitizeFileEntry(v, now);
      if (e) store.files[k] = e;
    }
  }
  if (isPlainObject(input.resources)) {
    for (const [k, v] of Object.entries(input.resources)) {
      if (!k || k.length > MAX_KEY_LEN) continue;
      const e = sanitizeResourceEntry(v, now);
      if (e) store.resources[k] = e;
    }
  }
  store.files = capEntries(store.files);
  store.resources = capEntries(store.resources);
  return store;
}

export function diffSince(store, sinceTs) {
  const pick = (m) => {
    const out = {};
    for (const [k, v] of Object.entries(m)) if (v.ts > sinceTs) out[k] = v;
    return out;
  };
  return { files: pick(store.files ?? {}), resources: pick(store.resources ?? {}) };
}

export function stripTombstones(store, now = Date.now(), ttlMs = TOMBSTONE_TTL_MS) {
  const cutoff = now - ttlMs;
  const pick = (m) => {
    const out = {};
    for (const [k, v] of Object.entries(m)) {
      if (v.deleted && v.ts < cutoff) continue;
      out[k] = v;
    }
    return out;
  };
  return { files: pick(store.files ?? {}), resources: pick(store.resources ?? {}) };
}

/** Remove tombstone entries (for applying a merged store to the local
 *  localStorage shape, which has no tombstone concept — sync.js keeps the
 *  tombstones separately so deletions still propagate on the next push). */
export function withoutTombstones(store) {
  const pick = (m) => {
    const out = {};
    for (const [k, v] of Object.entries(m)) if (!v.deleted) out[k] = v;
    return out;
  };
  return { files: pick(store.files ?? {}), resources: pick(store.resources ?? {}) };
}

export function tombstonesOf(store) {
  const pick = (m) => {
    const out = {};
    for (const [k, v] of Object.entries(m)) if (v.deleted) out[k] = v;
    return out;
  };
  return { files: pick(store.files ?? {}), resources: pick(store.resources ?? {}) };
}
