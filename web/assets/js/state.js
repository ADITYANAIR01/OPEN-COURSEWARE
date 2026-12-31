// Central state: catalog + library manifest + local progress store.

import { api } from "./api.js";

const PKEY = "ocw.progress.v1";

function loadProgress() {
  try {
    const p = JSON.parse(localStorage.getItem(PKEY));
    if (p && typeof p === "object") return { files: p.files || {}, resources: p.resources || {} };
  } catch { /* fresh start */ }
  return { files: {}, resources: {} };
}

export const state = {
  catalog: null,
  manifest: { files: [], topics: {}, fileCount: 0, totalBytes: 0 },
  captions: {}, // video library path -> [subtitle library paths] (data/captions.json)
  hls: {}, // video library path -> HLS dir (data/hls.json, scripts/make-hls.py)
  byPath: new Map(),
  progress: loadProgress(),
};

export async function initState() {
  const [c, m, cap, hl] = await Promise.all([
    api.catalog(),
    api.manifest(),
    api.captions().catch(() => ({ captions: {} })),
    api.hls().catch(() => ({ hls: {} })),
  ]);
  state.captions = cap?.captions && typeof cap.captions === "object" ? cap.captions : {};
  state.hls = hl?.hls && typeof hl.hls === "object" ? hl.hls : {};
  // Defensive: manifest paths are library/-relative. A catalog localPath may
  // still carry a "library/" prefix — normalize so resource→file matching works.
  for (const t of c?.topics || []) {
    for (const r of t.resources || []) {
      if (r.localPath) r.localPath = String(r.localPath).replace(/^library\//, "");
    }
  }
  state.catalog = c;
  state.manifest = m;
  reindex();
}

export function reindex() {
  state.byPath = new Map(state.manifest.files.map((f) => [f.path, f]));
}

export function saveProgress() {
  try { localStorage.setItem(PKEY, JSON.stringify(state.progress)); } catch { /* quota */ }
  // Lets optional sync listeners (web/assets/js/sync.js) push the delta
  // without state.js importing anything window-specific itself.
  try { window.dispatchEvent(new CustomEvent("ocw:progress-saved")); } catch { /* node/tests */ }
}

export const captionPathsFor = (path) => state.captions[path] || null;
export const hlsFor = (path) => state.hls[path] || null;

// ---------- topic / resource lookups ----------
export const topics = () => [...(state.catalog?.topics || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
export const topicById = (id) => topics().find((t) => t.id === id) || null;

export function resourceById(rid) {
  for (const t of topics()) {
    const r = t.resources?.find((x) => x.id === rid);
    if (r) return { topic: t, res: r };
  }
  return null;
}

export function ownerResource(path) {
  for (const t of topics()) {
    for (const r of t.resources || []) {
      if (r.localPath && (path === r.localPath || path.startsWith(r.localPath + "/"))) return { topic: t, res: r };
    }
  }
  return null;
}

// ---------- file helpers ----------
export const nat = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });

export const filesUnder = (prefix) =>
  state.manifest.files.filter((f) => f.path.startsWith(prefix + "/"));
export const videosUnder = (prefix) => filesUnder(prefix).filter((f) => f.kind === "video").sort(nat);
export const docsUnder = (prefix) => filesUnder(prefix).filter((f) => f.kind !== "video").sort(nat);
export const fileByPath = (p) => state.byPath.get(p) || null;

export function topicStats(t) {
  const prefixes = (t.resources || []).map((r) => r.localPath).filter(Boolean);
  const seen = new Set();
  const files = [];
  for (const p of prefixes) for (const f of filesUnder(p)) if (!seen.has(f.path)) { seen.add(f.path); files.push(f); }
  const vids = files.filter((f) => f.kind === "video");
  const done = vids.filter((v) => state.progress.files[v.path]?.done).length;
  return {
    files: files.length,
    videos: vids.length,
    docs: files.length - vids.length,
    bytes: files.reduce((s, f) => s + f.size, 0),
    doneVideos: done,
    pct: vids.length ? Math.round((done / vids.length) * 100) : 0,
    online: (t.resources || []).filter((r) => r.access !== "downloaded").length,
    downloaded: (t.resources || []).filter((r) => r.access === "downloaded").length,
  };
}

export function libraryStats() {
  const m = state.manifest;
  return { files: m.fileCount, bytes: m.totalBytes, videos: m.files.filter((f) => f.kind === "video").length };
}

// ---------- progress ----------
export function fileProgress(path) { return state.progress.files[path] || null; }

export function markFile(path, patch) {
  const cur = state.progress.files[path] || {};
  state.progress.files[path] = { ...cur, ...patch, ts: Date.now() };
  saveProgress();
}

export function markResource(id, patch) {
  const cur = state.progress.resources[id] || {};
  state.progress.resources[id] = { ...cur, ...patch, ts: Date.now() };
  saveProgress();
}

export function continueWatching(n = 6) {
  return Object.entries(state.progress.files)
    .filter(([p, v]) => v.t > 5 && !v.done && state.byPath.has(p))
    .sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0))
    .slice(0, n)
    .map(([p, v]) => ({ file: state.byPath.get(p), ...v }));
}

// ---------- search ----------
export function searchAll(qRaw) {
  const q = qRaw.trim().toLowerCase();
  if (!q) return { resources: [], files: [] };
  const resources = [];
  for (const t of topics()) {
    for (const r of t.resources || []) {
      const hay = [r.title, r.provider, t.name, ...(r.covers || []), r.notes || "", r.id].join(" ").toLowerCase();
      if (hay.includes(q)) resources.push({ topic: t, res: r });
    }
  }
  const files = state.manifest.files.filter((f) => f.name.toLowerCase().includes(q)).slice(0, 40);
  return { resources, files };
}

// ---------- formatting ----------
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function fmtBytes(b) {
  if (b == null) return "—";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let n = b;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n < 10 && i > 0 ? n.toFixed(1) : Math.round(n)} ${u[i]}`;
}

export function fmtTime(s) {
  if (!isFinite(s) || s == null) return "–:––";
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return h ? `${h}:${mm}:${String(ss).padStart(2, "0")}` : `${mm}:${String(ss).padStart(2, "0")}`;
}

export function relTime(ts) {
  if (!ts) return "";
  const d = Date.now() - ts;
  const mins = Math.round(d / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

// TEMP v2 additions — rails, resume, heatmap, notes (same progress store).
const dirOfPath = (p) => p.slice(0, p.lastIndexOf("/"));

export function watchedFiles(n = 400) {
  return Object.entries(state.progress.files)
    .filter(([p]) => state.byPath.has(p))
    .sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0))
    .slice(0, n)
    .map(([p, v]) => ({ file: state.byPath.get(p), ...v }));
}
export function inProgress() { return watchedFiles().filter((x) => !x.done && (x.t || 0) > 5); }
export function completedWatched() { return watchedFiles().filter((x) => x.done); }
export function lessonInfo(path) {
  const vids = videosUnder(dirOfPath(path));
  return { idx: vids.findIndex((f) => f.path === path) + 1, total: vids.length };
}
export function resumeCandidate() {
  const cw = continueWatching(1)[0];
  return cw ? { ...cw, ...lessonInfo(cw.file.path) } : null;
}
export function recentTopic() {
  const w = watchedFiles(1)[0];
  return w ? ownerResource(w.file.path)?.topic || null : null;
}
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function activityMap() {
  const map = new Map();
  const bump = (ts) => { if (!ts) return; const k = dayKey(new Date(ts)); map.set(k, (map.get(k) || 0) + 1); };
  for (const v of Object.values(state.progress.files)) bump(v.ts);
  for (const v of Object.values(state.progress.resources)) bump(v.ts);
  return map;
}
export function watchTotals() {
  let minutes = 0, doneVids = 0, partial = 0;
  for (const [p, v] of Object.entries(state.progress.files)) {
    if (!state.byPath.has(p)) continue;
    const dur = v.dur || 0, t = Math.min(v.t || 0, dur || Infinity);
    if (v.done) { doneVids++; minutes += Math.round((dur || t) / 60); }
    else if (t > 5) { partial++; minutes += Math.round(t / 60); }
  }
  return { minutes, doneVids, partial, resourcesDone: Object.values(state.progress.resources).filter((r) => r.done).length };
}
export function streakDays() {
  const map = activityMap(), cur = new Date();
  cur.setHours(0, 0, 0, 0);
  if (!map.has(dayKey(cur))) cur.setDate(cur.getDate() - 1);
  let s = 0;
  while (map.has(dayKey(cur))) { s++; cur.setDate(cur.getDate() - 1); }
  return s;
}
// ---------- device-profile identity ----------
// Progress is per browser profile (this localStorage store) — never synced, never
// shared. The device label tells the viewer WHICH profile they're in; renaming is
// cosmetic and stored alongside the progress store.
const DKEY = "ocw.device.name";
export function detectDevice() {
  const ua = navigator.userAgent;
  const os = /iPhone|iPod/.test(ua) ? "iPhone"
    : /Macintosh/.test(ua) && navigator.maxTouchPoints > 1 ? "iPad"
    : /Macintosh|Mac OS X/.test(ua) ? "Mac"
    : /Windows/.test(ua) ? "Windows"
    : /CrOS/.test(ua) ? "ChromeOS"
    : /Android/.test(ua) ? "Android"
    : /Linux/.test(ua) ? "Linux" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge"
    : /OPR\//.test(ua) ? "Opera"
    : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) ? "Chrome"
    : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${os} · ${browser}`;
}
export function deviceName() {
  try { const n = localStorage.getItem(DKEY); if (n && n.trim()) return n.trim(); } catch { /* private mode */ }
  return detectDevice();
}
export function setDeviceName(name) {
  const n = String(name || "").trim().slice(0, 40);
  try { if (n) localStorage.setItem(DKEY, n); else localStorage.removeItem(DKEY); } catch { /* private mode */ }
  return deviceName();
}

const NKEY = "ocw.notes.v1";
function loadNotes() { try { const n = JSON.parse(localStorage.getItem(NKEY)); return n && typeof n === "object" ? n : {}; } catch { return {}; } }
export const allNotes = () => loadNotes();
export function getNote(path) { return loadNotes()[path] || null; }
export function setNote(path, text) {
  const n = loadNotes();
  if (text && text.trim()) n[path] = { text, ts: Date.now() }; else delete n[path];
  try { localStorage.setItem(NKEY, JSON.stringify(n)); } catch { /* quota */ }
}