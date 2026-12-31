/**
 * Pure progress-merge logic for OpenCourseware cross-device sync
 * (AWS Pattern 2, Phase ③ — see docs/AWS-RE-EVALUATION.md §3.3).
 *
 * No AWS, no I/O, no globals mutated: the Lambda handler, unit tests, and
 * (via the hand-mirrored web/assets/js/progress-merge.mjs) the browser all
 * converge on the same store shape the SPA already uses in localStorage
 * (`ocw.progress.v1`): { files: {path: entry}, resources: {id: entry} }.
 *
 * Merge spec (refined in the re-evaluation):
 *  - per-entry last-write-wins on the client timestamp `ts`;
 *  - if both timestamps fall within a ±5 s tie window, the SERVER
 *    receive-time (`srvTs`, stamped by the handler on every PUT) decides —
 *    this arbitrates clock skew between devices;
 *  - still tied → deterministic canonical-JSON comparison, so merge(a, b)
 *    === merge(b, a) on every device (convergence without coordination);
 *  - deletions are tombstones (`deleted: true` entries), propagated like
 *    any other entry and garbage-collected after a TTL;
 *  - payload hygiene: entries over 10 KB of JSON, malformed shapes, and
 *    implausible timestamps are dropped/clamped in sanitizeStore().
 *
 * The browser mirror (web/assets/js/progress-merge.mjs) implements the
 * identical rules and is covered by parity tests with the same cases.
 */

export interface FileEntry {
  t?: number;
  dur?: number | null;
  done?: boolean;
  ts: number;
  /** Server receive-time (ms), stamped by the sync handler. Tiebreak only. */
  srvTs?: number;
  deleted?: boolean;
}

export interface ResourceEntry {
  done?: boolean;
  ts: number;
  srvTs?: number;
  deleted?: boolean;
}

export interface ProgressStore {
  files: Record<string, FileEntry>;
  resources: Record<string, ResourceEntry>;
}

/** Per-entry JSON size cap (spec: ~10 KB payload cap). */
export const MAX_ENTRY_BYTES = 10 * 1024;
/** Per-request body cap for PUT /progress; clients chunk deltas under this. */
export const MAX_BODY_BYTES = 10 * 1024;
/** Hard cap on entries kept per store (newest win). */
export const MAX_ENTRIES = 10_000;
/** ± window where client timestamps are treated as tied → srvTs decides. */
export const TIE_WINDOW_MS = 5_000;
/** Client timestamps further than this into the future are clamped to now+this. */
export const MAX_FUTURE_SKEW_MS = 5 * 60_000;
/** Tombstones are retained this long before GC (default 90 days). */
export const TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_KEY_LEN = 512;

type Entry = FileEntry | ResourceEntry;

/** JSON with sorted object keys — the deterministic final tiebreak. */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(",")}]`;
  const parts = Object.keys(v as Record<string, unknown>)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson((v as Record<string, unknown>)[k])}`);
  return `{${parts.join(",")}}`;
}

function entryBytes(e: unknown): number {
  return new TextEncoder().encode(canonicalJson(e)).length;
}

/**
 * Pick the winning entry. Pure and order-independent:
 * later `ts` wins outside the tie window; inside it, later `srvTs` wins;
 * final tie → lexicographically greater canonical JSON wins.
 */
export function mergeEntry<T extends Entry>(a: T | undefined, b: T | undefined): T | undefined {
  if (!a) return b;
  if (!b) return a;
  const dt = a.ts - b.ts;
  if (Math.abs(dt) > TIE_WINDOW_MS) return dt > 0 ? a : b;
  const ds = (a.srvTs ?? 0) - (b.srvTs ?? 0);
  if (ds !== 0) return ds > 0 ? a : b;
  return canonicalJson(a) >= canonicalJson(b) ? a : b;
}

function mergeMap<T extends Entry>(
  x: Record<string, T>,
  y: Record<string, T>
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const k of Object.keys(x)) out[k] = x[k];
  for (const k of Object.keys(y)) {
    const w = mergeEntry(out[k], y[k]);
    if (w) out[k] = w;
  }
  return out;
}

/** Union-merge two stores (either side may be partial). Order-independent. */
export function mergeStores(a: ProgressStore, b: ProgressStore): ProgressStore {
  return {
    files: mergeMap(a.files ?? {}, b.files ?? {}),
    resources: mergeMap(a.resources ?? {}, b.resources ?? {}),
  };
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const num = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;

function sanitizeFileEntry(v: unknown, now: number): FileEntry | null {
  if (!isPlainObject(v)) return null;
  let ts = num(v.ts);
  if (ts === undefined || ts <= 0) return null;
  ts = Math.min(ts, now + MAX_FUTURE_SKEW_MS);
  const e: FileEntry = { ts };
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

function sanitizeResourceEntry(v: unknown, now: number): ResourceEntry | null {
  if (!isPlainObject(v)) return null;
  let ts = num(v.ts);
  if (ts === undefined || ts <= 0) return null;
  ts = Math.min(ts, now + MAX_FUTURE_SKEW_MS);
  const e: ResourceEntry = { ts };
  if (v.done === true) e.done = true;
  if (v.deleted === true) e.deleted = true;
  const srv = num(v.srvTs);
  if (srv !== undefined && srv > 0) e.srvTs = srv;
  return entryBytes(e) <= MAX_ENTRY_BYTES ? e : null;
}

function capEntries<T extends Entry>(map: Record<string, T>): Record<string, T> {
  const keys = Object.keys(map);
  if (keys.length <= MAX_ENTRIES) return map;
  const keep = new Set(
    keys
      .sort((x, y) => map[y].ts - map[x].ts)
      .slice(0, MAX_ENTRIES)
  );
  const out: Record<string, T> = {};
  for (const k of keys) if (keep.has(k)) out[k] = map[k];
  return out;
}

/**
 * Validate/coerce untrusted input (HTTP body or stored JSON) into a clean
 * ProgressStore. Unknown keys/fields are dropped; over-10KB entries are
 * dropped; future timestamps are clamped into the skew window.
 */
export function sanitizeStore(input: unknown, now: number = Date.now()): ProgressStore {
  const store: ProgressStore = { files: {}, resources: {} };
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

/** Entries changed after `sinceTs` — the delta a client PUTs to the server. */
export function diffSince(store: ProgressStore, sinceTs: number): ProgressStore {
  const pick = <T extends Entry>(m: Record<string, T>): Record<string, T> => {
    const out: Record<string, T> = {};
    for (const [k, v] of Object.entries(m)) if (v.ts > sinceTs) out[k] = v;
    return out;
  };
  return { files: pick(store.files ?? {}), resources: pick(store.resources ?? {}) };
}

/**
 * Drop tombstones older than the TTL. Apply only when the peer has also
 * moved past them (e.g. server-side on read after TTL, or both devices
 * leave tombstones in place indefinitely — local store size is trivial).
 */
export function stripTombstones(
  store: ProgressStore,
  now: number = Date.now(),
  ttlMs: number = TOMBSTONE_TTL_MS
): ProgressStore {
  const cutoff = now - ttlMs;
  const pick = <T extends Entry>(m: Record<string, T>): Record<string, T> => {
    const out: Record<string, T> = {};
    for (const [k, v] of Object.entries(m)) {
      if (v.deleted && v.ts < cutoff) continue;
      out[k] = v;
    }
    return out;
  };
  return { files: pick(store.files ?? {}), resources: pick(store.resources ?? {}) };
}
