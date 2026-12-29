// Central state: catalog + library manifest + local progress store.

import { api } from "./api.js";

const PKEY = "ocw.progress.v1";
const TKEY = "ocw.theme";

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
  byPath: new Map(),
  progress: loadProgress(),
};

export async function initState() {
  const [c, m] = await Promise.all([api.catalog(), api.manifest()]);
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
}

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

export function lastWatched() {
  const entries = Object.entries(state.progress.files).sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0));
  for (const [p] of entries) if (state.byPath.has(p)) return p;
  return null;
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

export function prettyName(name) {
  return String(name || "")
    .replace(/\.(mp4|pdf|zip|epub|ipynb|csv|json|py|html|md|txt)$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/mit(\d+)/i, "MIT $1")
    .trim();
}

// ---------- theme ----------
export function initTheme() {
  const saved = localStorage.getItem(TKEY);
  const theme = saved || "dark";
  document.documentElement.dataset.theme = theme;
  return theme;
}
export function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem(TKEY, next);
  return next;
}