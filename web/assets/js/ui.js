// Shared UI primitives: toasts, rings, badges, name formatting, empty states.

import { esc, fmtBytes, fmtTime } from "./state.js";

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

// ---------- progress ring ----------
export function ringSVG(pct, size = 26) {
  const r = (size - 4) / 2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.min(100, Math.max(0, pct)) / 100);
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle class="track" cx="${size / 2}" cy="${size / 2}" r="${r.toFixed(2)}"/>
    <circle class="val" cx="${size / 2}" cy="${size / 2}" r="${r.toFixed(2)}" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}"/>
  </svg>`;
}

// ---------- file kinds ----------
export const KIND_ICON = {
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
  let s = String(file.name).replace(/\.[a-z0-9]+$/i, "");
  s = s.replace(/[_-]?(300k|360p_16_9|360p|720p|1080p|480p|ia)$/i, "");
  s = s.replace(/[_-]version[_-]?\d+(?:_\d+)*/gi, "");
  s = s.replace(/^MIT\d+_\d+S\d+_/i, "")
       .replace(/^MIT\d+_\d{4}[A-Z]{1,2}\d+_/i, "")
       .replace(/^mit\d+_[\da-z]+_/i, "");
  s = s.replace(/[_-]+/g, " ").trim();
  s = s.replace(/^\d{4}[a-z]\s+/i, "");
  s = s.replace(/^lec(\d+)/i, "Lecture $1");
  s = s.replace(/\bversion \d+\b|\bmulti\b/gi, "").replace(/\s+/g, " ").trim();
  return s || file.name;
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
    <p class="muted small mt-2">${body}</p>${actionHTML ? `<div class="mt-4 row" style="justify-content:center">${actionHTML}</div>` : ""}</div>`;
}

export { esc, fmtBytes, fmtTime };