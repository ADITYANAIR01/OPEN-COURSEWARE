// Shared UI primitives: toasts, badges, name formatting, empty states.

import { esc, ownerResource } from "./state.js";
import { thumbUrl } from "./api.js";

// Real video thumbnail: server-extracted first frame (GET /thumb/<path>, qlmanage —
// no AI, no image input). If the frame is missing/unsupported the img removes itself
// on error and the card's procedural gradient (set inline) shows through instead.
export const thumbImg = (f) =>
  `<img class="timg" loading="lazy" decoding="async" src="${thumbUrl(f.path)}" alt="" onerror="this.remove()">`;

// ---------- toasts ----------
export function toast(msg, kind = "ok", ms = 2600) {
  const box = document.getElementById("toasts");
  if (!box) return;
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity .3s";
    setTimeout(() => el.remove(), 320);
  }, ms);
}

// ---------- file kinds ----------
const KIND_ICON = {
  video: "🎬", pdf: "📕", archive: "🗜️", book: "📚", notebook: "📓",
  data: "📊", code: "🧩", doc: "📄", image: "🖼️", other: "📦",
};
export const KIND_LABEL = {
  video: "Videos", pdf: "PDFs", archive: "Archives", book: "Books", notebook: "Notebooks",
  data: "Data", code: "Code", doc: "Documents", image: "Images", other: "Other",
};
export const kindIcon = (k) => KIND_ICON[k] || "📦";

// ---------- display names ----------
const TEXT_EXT = ["md", "txt", "py", "sql", "js", "r", "csv", "json", "ipynb", "sh", "yml", "yaml", "toml"];
export const isTexty = (f) => TEXT_EXT.includes(f.ext);

export function dispName(file) {
  let raw = String(file.name).replace(/\.[a-z0-9]+$/i, "");
  // OCW static_resources files are named <md5>_<rest>: the hash is noise, and
  // when <rest> is just an 11-char YouTube id the name carries no meaning at
  // all (252 hashed PDFs in the manifest) — fall through to the owner
  // resource's title below instead of showing "0dd65f… Cks6Wn29TLg".
  const hm = raw.match(/^[0-9a-f]{20,}([_-](.+))?$/i);
  if (hm) {
    raw = hm[2] || "";
    if (/^[A-Za-z0-9_-]{11}$/.test(raw.trim())) raw = "";
  }
  let s = raw;
  s = s.replace(/[_-]?(300k|360p_16_9|360p|720p|1080p|480p|ia)$/i, "");
  s = s.replace(/[_-]version[_-]?\d+(?:_\d+)*/gi, "");
  s = s.replace(/^MIT\d+_\d+S\d+_/i, "")
       .replace(/^MIT\d+_\d{4}[A-Z]{1,2}\d+_/i, "")
       .replace(/^mit\d+_[\da-z]+_/i, "");
  s = s.replace(/[_-]+/g, " ").trim();
  s = s.replace(/^\d{4}[a-z]\s+/i, "");
  s = s.replace(/^lec(\d+)/i, "Lecture $1");
  s = s.replace(/\bversion \d+\b|\bmulti\b/gi, "").replace(/\s+/g, " ").trim();
  if (s) return s;
  // Name was pure hash/id noise — prefer the catalog title of the course
  // that owns this file (e.g. "The Analytics Edge (15.071) (PDF)").
  const own = file.path ? ownerResource(file.path) : null;
  if (own?.res) return `${own.res.title} (${String(file.ext || "").toUpperCase() || "file"})`;
  return file.name;
}

// ---------- badges ----------
export function accessBadge(r) {
  if (r.access === "downloaded") return `<span class="badge offline" title="Stored in library/ — works offline">⬇ OFFLINE</span>`;
  if (r.access === "tool") return `<span class="badge tool" title="Free official tool">🔧 TOOL</span>`;
  return `<span class="badge online" title="Free online — no login needed">🌐 ONLINE</span>`;
}

export function mediaBadges(r) {
  const b = [];
  if (r.embed) b.push(`<span class="badge hd" title="Official provider stream embedded — up to 1080p, no login">▶ 1080p STREAM</span>`);
  if (r.community) b.push(`<span class="badge community" title="Third-party community content, not the vendor">COMMUNITY</span>`);
  if (r.noLogin) b.push(`<span class="badge">no login</span>`);
  if (r.license) b.push(`<span class="badge cc">${esc(r.license)}</span>`);
  if (r.year) b.push(`<span class="badge">${esc(String(r.year))}</span>`);
  return `<div class="badges">${b.join("")}</div>`;
}

// ---------- breadcrumbs ----------
export function crumbsHTML(list) {
  if (!list || !list.length) return "";
  return list
    .map((c, i) => {
      const last = i === list.length - 1;
      const node = last || !c.href ? `<span>${esc(c.label)}</span>` : `<a href="${c.href}">${esc(c.label)}</a>`;
      return i ? `<span class="sep">/</span>${node}` : node;
    })
    .join(" ");
}

// ---------- empty / error states ----------
export function emptyState(icon, title, body = "", actionHTML = "") {
  return `<div class="empty"><div class="big">${icon}</div><h3>${esc(title)}</h3>
    <p class="muted small mt2">${body}</p>${actionHTML ? `<div class="mt4 row" style="justify-content:center">${actionHTML}</div>` : ""}</div>`;
}

export { esc };