// Optional cross-device progress sync (AWS Pattern 2 Phase ③).
//
// Deliberately inert unless BOTH are present:
//   1. /sync-config.json — {endpoint} written by CI from the CDK
//      OcwcProgressStack outputs (absent locally / pre-Phase-③ deploys), and
//   2. a signed-in session (web/assets/js/auth.js manages the ID token in
//      localStorage "ocw.sync.idToken", with refresh-on-expiry/401).
// Signed-out = localStorage-only, exactly as before (no login wall — the
// README's "no login" principle). This module handles pull/merge/push.
//
// Protocol (cdk/lambda/progress/handler.ts): GET /progress returns the full
// store; PUT /progress accepts a ≤10 KB delta, entries merge per-entry LWW
// with server receive-time tiebreak (web/assets/js/progress-merge.mjs).

import { state, saveProgress } from "./state.js";
import { getIdToken } from "./auth.js";
import {
  mergeStores, sanitizeStore, diffSince, withoutTombstones, tombstonesOf,
  MAX_BODY_BYTES,
} from "./progress-merge.mjs";

const LAST_KEY = "ocw.sync.lastTs";
const TOMB_KEY = "ocw.sync.tombstones";

let cfg = null;
let timer = null;
let pushing = false;
let retried = false;
let bound = false;

const getLS = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const setLS = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const lastTs = () => Number(getLS(LAST_KEY) || 0);

function loadTombstones() {
  try { return sanitizeStore(JSON.parse(getLS(TOMB_KEY) || "{}")); }
  catch { return { files: {}, resources: {} }; }
}
function saveTombstones(t) {
  setLS(TOMB_KEY, JSON.stringify(t));
}

async function req(method, body) {
  const tok = await getIdToken();
  if (!tok) throw new Error("sync: not signed in");
  const call = (t) => fetch(cfg.endpoint.replace(/\/$/, "") + "/progress", {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  let r = await call(tok);
  if (r.status === 401) { // access token rotated/expired → refresh once
    const fresh = await getIdToken(true);
    if (fresh && fresh !== tok) r = await call(fresh);
  }
  if (!r.ok) throw new Error(`sync ${method} → ${r.status}`);
  return r.json();
}

async function pull() {
  const remote = await req("GET");
  const merged = mergeStores(sanitizeStore(state.progress), sanitizeStore(remote));
  saveTombstones(tombstonesOf(merged));
  state.progress = withoutTombstones(merged);
  saveProgress(); // persists + fires ocw:progress-saved (debounced push below)
  setLS(LAST_KEY, String(remote.serverTime || Date.now()));
}

async function pushDelta() {
  if (pushing || !cfg) return;
  pushing = true;
  try {
    const candidate = mergeStores(sanitizeStore(state.progress), loadTombstones());
    const delta = diffSince(candidate, lastTs());
    const entries = [
      ...Object.entries(delta.files).map(([key, entry]) => ({ kind: "files", key, entry })),
      ...Object.entries(delta.resources).map(([key, entry]) => ({ kind: "resources", key, entry })),
    ].sort((x, y) => x.entry.ts - y.entry.ts);
    if (!entries.length) return;

    // Greedy packing under the server's per-request byte cap.
    let chunk = { files: {}, resources: {} };
    let maxTs = lastTs();
    const flush = async () => {
      if (!Object.keys(chunk.files).length && !Object.keys(chunk.resources).length) return;
      await req("PUT", chunk);
      setLS(LAST_KEY, String(maxTs));
      chunk = { files: {}, resources: {} };
    };
    for (const e of entries) {
      chunk[e.kind][e.key] = e.entry;
      maxTs = Math.max(maxTs, e.entry.ts);
      if (JSON.stringify(chunk).length > MAX_BODY_BYTES - 256) await flush();
    }
    await flush();
    retried = false;
  } catch {
    // Offline / expired token: stay local; one delayed retry, then quiet.
    if (!retried) { retried = true; schedule(30_000); }
  } finally {
    pushing = false;
  }
}

function schedule(delay = 2500) {
  clearTimeout(timer);
  timer = setTimeout(() => { pushDelta().catch(() => {}); }, delay);
}

async function loadCfg() {
  if (cfg) return cfg;
  try {
    const r = await fetch("/sync-config.json");
    if (r.ok) cfg = await r.json();
  } catch { /* not configured */ }
  return cfg;
}

/** Pull + push when signed in. Resolves true if a pull merged remote state. */
async function syncNow() {
  const c = await loadCfg();
  if (!c?.endpoint || !(await getIdToken())) return false;
  try {
    await pull();
    retried = false;
    await pushDelta();
    return true;
  } catch {
    return false; // local-only mode continues unaffected
  }
}

/** Boot hook (called from app.js). Resolves true if a pull merged remote
 *  state in (caller re-renders); false when sync is disabled/unavailable. */
export async function initSync() {
  if (typeof window === "undefined") return false;
  const c = await loadCfg();
  if (!c?.endpoint) return false;
  if (!bound) {
    bound = true;
    window.addEventListener("ocw:progress-saved", () => schedule());
    window.addEventListener("ocw:signed-in", () => {
      syncNow().then((pulled) => {
        if (pulled) window.dispatchEvent(new CustomEvent("ocw:progress"));
      }).catch(() => {});
    });
  }
  return syncNow();
}
