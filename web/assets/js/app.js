// App shell v2 — masthead + topic chip bar, search suggestions, progress export/import.

import {
  state, initState, reindex, topics, topicStats, libraryStats, fmtBytes,
  saveProgress, searchAll, inProgress, completedWatched, deviceName, setDeviceName,
} from "./state.js";
import { api } from "./api.js";
import { toast, crumbsHTML, dispName, esc } from "./ui.js";
import * as views from "./views.js";
import { cleanupWatch, getKeys } from "./player.js";
import { closeNotes } from "./notes.js";
import { initSync } from "./sync.js";
import { mountAuth } from "./auth.js";

const $ = (s) => document.querySelector(s);
const viewEl = $("#view"), chipBar = $("#chipBar"), statsEl = $("#libStats"), searchInput = $("#searchInput"), deviceBadgeEl = $("#deviceBadge");

const routes = [
  { re: /^#\/$/, run: () => views.renderHome() },
  { re: /^#\/progress$/, run: () => views.renderProgress() },
  { re: /^#\/topic\/([\w-]+)$/, run: (m) => views.renderTopic(m[1]) },
  { re: /^#\/browse\/(.+)$/, run: (m) => views.renderBrowse(decodeURIComponent(m[1])) },
  { re: /^#\/watch\/(.+)$/, run: (m) => views.renderWatch(decodeURIComponent(m[1])) },
  { re: /^#\/doc\/(.+)$/, run: (m) => views.renderDoc(decodeURIComponent(m[1])) },
  { re: /^#\/online\/([\w.\-]+)$/, run: (m) => views.renderOnline(decodeURIComponent(m[1])) },
  { re: /^#\/search(?:\?(.*))?$/, run: (m) => views.renderSearch(new URLSearchParams(m[1] || "").get("q") || "") },
];

function renderRoute() {
  cleanupWatch(); closeNotes(); hideSuggest();
  const hash = location.hash || "#/";
  // Navigating via chips/links resets the masthead search (the #/search view
  // keeps its own ?q= in the URL, so only clear when leaving for elsewhere).
  if (searchInput && !hash.startsWith("#/search")) searchInput.value = "";
  for (const r of routes) { const m = hash.match(r.re); if (m) return paint(r.run(m)); }
  paint(views.renderHome());
}
function paint(out) {
  const crumbs = out.crumbs?.length > 1 ? `<nav class="crumbs">${crumbsHTML(out.crumbs)}</nav>` : "";
  viewEl.innerHTML = crumbs + (out.html || "");
  document.title = out.title ? `${out.title} · OpenCourseware` : "OpenCourseware";
  if (out.mount) out.mount(viewEl);
  window.scrollTo({ top: 0 });
  if (document.activeElement === searchInput) searchInput.blur();
  renderChrome();
}

// ---------- chip bar + footer stats ----------
// The chip bar scrolls horizontally (12 topics + actions overflow on most
// widths); scrollbar is hidden, so fade whichever edge still has content
// beyond it, and keep the active chip scrolled into view on route change.
function updateChipFade() {
  if (!chipBar) return;
  const max = chipBar.scrollWidth - chipBar.clientWidth;
  chipBar.classList.toggle("fade-l", chipBar.scrollLeft > 4);
  chipBar.classList.toggle("fade-r", max > 4 && chipBar.scrollLeft < max - 4);
}
function scrollActiveChip() {
  const a = chipBar?.querySelector(".chip.active");
  if (!a) return;
  const left = a.offsetLeft - 20, view = chipBar.clientWidth;
  if (left < chipBar.scrollLeft || left + a.offsetWidth > chipBar.scrollLeft + view)
    chipBar.scrollTo({ left: Math.max(0, left), behavior: "smooth" });
}
function renderChrome() {
  const hash = location.hash || "#/";
  const activeId = (hash.match(/^#\/topic\/([\w-]+)/) || [])[1];
  const doneN = completedWatched().length, wipN = inProgress().length;
  chipBar.innerHTML = `
    <a class="chip ${hash === "#/" || hash === "" ? "active" : ""}" href="#/">🏠 Home</a>
    <a class="chip ${hash.startsWith("#/progress") ? "active" : ""}" href="#/progress" title="${doneN} completed · ${wipN} in progress">📊 My progress <span class="faint">${doneN} done · ${wipN} in progress</span></a>
    <button class="chip accent" id="chipSurprise">🎲 Surprise me</button>
    <span class="chip-sep"></span>
    ${topics().map((t) => {
      const st = topicStats(t);
      return `<a class="chip ${t.id === activeId ? "active" : ""}" href="#/topic/${encId(t.id)}" title="${st.pct}% · ${st.videos} videos">${t.icon || "📚"} ${t.name}${st.pct ? ` · ${st.pct}%` : ""}</a>`;
    }).join("")}`;
  chipBar.querySelector("#chipSurprise")?.addEventListener("click", surpriseMe);
  const lib = libraryStats();
  if (statsEl) statsEl.textContent = `💾 ${lib.files} files · ${fmtBytes(lib.bytes)} · ${lib.videos} videos · catalog v${state.catalog?.version || "?"} · ${state.catalog?.updated || ""}`;
  if (deviceBadgeEl) deviceBadgeEl.textContent = `🖥 ${deviceName()}`;
  updateChipFade(); scrollActiveChip();
}
const encId = encodeURIComponent;

// ---------- search suggestions ----------
let sugBox = null, sugItems = [], sugIdx = -1;
function ensureSuggest() {
  if (sugBox) return sugBox;
  sugBox = document.createElement("div");
  sugBox.className = "suggest"; sugBox.id = "suggestBox";
  $("#searchWrap").appendChild(sugBox);
  return sugBox;
}
function hideSuggest() { if (sugBox) sugBox.innerHTML = ""; sugItems = []; sugIdx = -1; }
function showSuggest(q) {
  const box = ensureSuggest();
  if (!q.trim()) return hideSuggest();
  const { resources, files } = searchAll(q);
  const res = resources.slice(0, 4).map(({ topic: t, res: r }) => ({
    icon: r.embed || r.media === "video" ? "🎬" : r.localPath ? "⬇" : "🌐", text: r.title, meta: t.name,
    href: r.localPath ? `#/browse/${encodeURIComponent(r.localPath)}` : (r.embed ? `#/online/${encodeURIComponent(r.id)}` : r.providerUrl || "#/"),
    ext: r.localPath || r.embed ? "" : ` target="_blank" rel="noopener"`,
  }));
  const vids = files.filter((f) => f.kind === "video").slice(0, 4).map((f) => ({
    icon: "🎬", text: dispName(f), meta: f.provider || f.topic, href: `#/watch/${encodeURIComponent(f.path)}`, ext: "",
  }));
  sugItems = [...res, ...vids];
  if (!sugItems.length) return hideSuggest();
  const item = (s) => `<a class="sug-item" href="${s.href}"${s.ext} title="${s.text.replace(/</g, "&lt;")}"><span>${s.icon}</span><span class="sg-main"><span class="st">${s.text.replace(/</g, "&lt;")}</span><span class="sm">${s.meta.replace(/</g, "&lt;")}</span></span></a>`;
  box.innerHTML = `${res.length ? `<div class="sug-group">Resources</div>${res.map(item).join("")}` : ""}${vids.length ? `<div class="sug-group">Videos</div>${vids.map(item).join("")}` : ""}`;
  box.querySelectorAll(".sug-item").forEach((a) => a.addEventListener("click", hideSuggest));
}
function paintSug() { sugBox?.querySelectorAll(".sug-item").forEach((a, i) => a.classList.toggle("active", i === sugIdx)); }
function fitPlaceholder() {
  if (!searchInput) return;
  searchInput.placeholder = searchInput.clientWidth < 230 ? "Search…  ( / )" : "Search courses, lectures, files…  ( / )";
}
function goSearch() {
  if (sugIdx >= 0 && sugItems[sugIdx]) {
    const s = sugItems[sugIdx]; hideSuggest();
    if (s.ext) window.open(s.href, "_blank", "noopener"); else location.hash = s.href;
  } else {
    const q = searchInput.value.trim(); hideSuggest();
    location.hash = q ? `#/search?q=${encodeURIComponent(q)}` : "#/";
  }
  searchInput.blur();
}

function paintThemeBtn() {
  const b = $("#themeBtn");
  if (!b) return;
  const light = document.documentElement.dataset.theme === "light";
  b.textContent = light ? "🌙" : "☀️";
  b.title = light ? "Switch to dark theme" : "Switch to light theme";
}

// ---------- keyboard help overlay (?) ----------
function showKeyboardHelp() {
  document.querySelector(".modal-backdrop")?.remove();
  const keys = getKeys();
  const bindBtn = (action, label) =>
    `<button class="chip" data-bind="${action}" title="Click, then press a key to rebind">${esc((keys[action] || "").toUpperCase())}</button>`;
  const rows = [
    ["<kbd>/</kbd>", "Focus search"],
    ["<kbd>Space</kbd> / <kbd>K</kbd>", "Play / pause (watch page)"],
    ["<kbd>←</kbd> <kbd>→</kbd>", "Seek ∓ 5 seconds"],
    ["<kbd>J</kbd> / <kbd>L</kbd>", "Seek ∓ 10 seconds"],
    [bindBtn("fullscreen"), "Fullscreen player"],
    [`${bindBtn("next")} / ${bindBtn("prev")}`, "Next / previous lecture"],
    [bindBtn("done"), "Toggle lecture complete"],
    [bindBtn("notes"), "Notes drawer"],
    ["<kbd>↑</kbd> <kbd>↓</kbd> + <kbd>Enter</kbd>", "Search suggestions"],
    ["<kbd>Esc</kbd>", "Close dialog / suggestions"],
  ].map(([k, v]) => `<div class="row between" style="padding:7px 0;border-bottom:1px solid var(--line)"><span>${k}</span><span class="muted small">${v}</span></div>`).join("")
    + `<p class="faint xs mt2">Letter shortcuts (chips) are rebindable: click one, then press any letter key. Saved in this browser profile.</p>`;
  const wrap = document.createElement("div");
  wrap.className = "modal-backdrop";
  wrap.innerHTML = `<div class="modal-card" role="dialog" aria-label="Keyboard shortcuts">
    <h2 style="font-size:20px">⌨️ Keyboard shortcuts</h2>
    <div class="mt2">${rows}</div>
    <div class="mt3"><button class="btn btn-primary btn-sm" id="kbdClose">Done</button></div></div>`;
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.querySelector("#kbdClose").addEventListener("click", close);
  wrap.addEventListener("click", (e) => { if (e.target === wrap) close(); });
  wrap.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  wrap.querySelectorAll("[data-bind]").forEach((b) => b.addEventListener("click", () => {
    const action = b.dataset.bind;
    b.textContent = "press a letter…";
    const capture = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      document.removeEventListener("keydown", capture, true);
      if (ev.key && ev.key.length === 1 && !["/", "?"].includes(ev.key)) {
        const all = getKeys();
        all[action] = ev.key.toLowerCase();
        try { localStorage.setItem("ocw.keys.v1", JSON.stringify(all)); } catch { /* private mode */ }
        toast(`${action} → ${ev.key.toUpperCase()}`);
      }
      showKeyboardHelp(); // repaint with the new binding
    };
    document.addEventListener("keydown", capture, true);
  }));
  wrap.querySelector("#kbdClose").focus();
}

// ---------- actions ----------
async function rescan() {
  const btn = $("#rescanBtn"); if (btn) btn.textContent = "…";
  try {
    await api.rescan();
    state.manifest = await api.manifest(true);
    reindex(); renderChrome();
    toast(`Rescanned: ${state.manifest.fileCount} files · ${fmtBytes(state.manifest.totalBytes)}`, "ok");
    renderRoute();
  } catch (e) { toast("Rescan failed: " + e.message, "err"); }
  finally { if (btn) btn.textContent = "⟳"; }
}
function exportProgress() {
  const files = Object.keys(state.progress.files || {}).length;
  if (!files && !Object.keys(state.progress.resources || {}).length) { toast("Nothing to export yet", "err"); return; }
  let notes = {};
  try { notes = JSON.parse(localStorage.getItem("ocw.notes.v1") || "{}"); } catch { /* none */ }
  const blob = new Blob([JSON.stringify({ ...state.progress, notes }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = `ocw-progress-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Progress exported", "ok");
}
function importProgress(file) {
  const reader = new FileReader();
  reader.onload = () => {
    let data;
    try { data = JSON.parse(reader.result); } catch { toast("Invalid JSON", "err"); return; }
    if (!data?.files && !data?.resources) { toast("Not an OpenCourseware backup", "err"); return; }
    if (!confirm("Merge this backup into current progress?")) return;
    state.progress.files = { ...(state.progress.files || {}), ...(data.files || {}) };
    state.progress.resources = { ...(state.progress.resources || {}), ...(data.resources || {}) };
    saveProgress();
    if (data.notes) { try { localStorage.setItem("ocw.notes.v1", JSON.stringify({ ...JSON.parse(localStorage.getItem("ocw.notes.v1") || "{}"), ...data.notes })); } catch {} }
    renderRoute(); toast("Imported", "ok");
  };
  reader.onerror = () => toast("Could not read file", "err");
  reader.readAsText(file);
}
function surpriseMe() {
  const vids = state.manifest.files.filter((f) => f.kind === "video");
  if (!vids.length) return;
  const un = vids.filter((v) => !state.progress.files[v.path]?.done);
  const pool = un.length ? un : vids;
  location.hash = `#/watch/${encodeURIComponent(pool[Math.floor(Math.random() * pool.length)].path)}`;
}
function showLoadError(err) {
  viewEl.innerHTML = `<div class="empty"><div class="big">⚠️</div><h2>Couldn't load the library data</h2>
    <p class="muted small mt1">The request to <b>${location.origin}</b> failed (${String(err?.message || err).replace(/</g, "&lt;")}).</p>
    <p class="muted small mt1">Start the server from this folder with <span class="mono">python server/serve.py --port 8765</span> (Windows: <span class="mono">python server\\serve.py</span>), then open <a href="http://127.0.0.1:8765" style="color:var(--accent)">http://127.0.0.1:8765</a> — or use the live site at <a href="https://opencourseware.adityanair.tech">opencourseware.adityanair.tech</a>.</p>
    <p class="mt2"><button class="btn btn-primary" onclick="location.reload()">↻ Try again</button></p></div>`;
  if (statsEl) statsEl.textContent = "library not loaded — see above";
}

// ---------- boot ----------
function bind() {
  fitPlaceholder();
  window.addEventListener("resize", () => { fitPlaceholder(); updateChipFade(); });
  chipBar?.addEventListener("scroll", updateChipFade, { passive: true });
  window.addEventListener("hashchange", renderRoute);
  window.addEventListener("ocw:progress", renderChrome);
  searchInput?.addEventListener("input", () => showSuggest(searchInput.value));
  searchInput?.addEventListener("focus", () => showSuggest(searchInput.value));
  searchInput?.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); if (!sugItems.length) return;
      sugIdx = e.key === "ArrowDown" ? Math.min(sugItems.length - 1, sugIdx + 1) : Math.max(0, sugIdx - 1);
      paintSug();
    } else if (e.key === "Enter") goSearch();
    else if (e.key === "Escape") hideSuggest();
  });
  $("#searchGo")?.addEventListener("click", goSearch);
  document.addEventListener("click", (e) => { if (!e.target.closest(".search-wrap")) hideSuggest(); });
  document.addEventListener("keydown", (e) => {
    if (/input|textarea/i.test(document.activeElement?.tagName || "")) return;
    if (e.key === "/") { e.preventDefault(); searchInput?.focus(); }
    else if (e.key === "?") { e.preventDefault(); showKeyboardHelp(); }
  });
  mountAuth($("#accountBtn"));
  paintThemeBtn();
  $("#themeBtn")?.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("ocw.theme", next); } catch { /* private mode */ }
    paintThemeBtn();
  });
  $("#surpriseBtn")?.addEventListener("click", surpriseMe);
  $("#rescanBtn")?.addEventListener("click", rescan);
  // Cloud build (S3 + CloudFront static): no server to rescan — the manifest is a
  // build artifact regenerated + invalidated at deploy time, so hide the button.
  if (!["localhost", "127.0.0.1", "[::1]", ""].includes(location.hostname)) {
    $("#rescanBtn")?.remove();
  }
  $("#exportBtn")?.addEventListener("click", exportProgress);
  deviceBadgeEl?.addEventListener("click", () => {
    const n = prompt("Name this device profile (shown in the footer).\nLeave empty to use the auto-detected name:", deviceName());
    if (n === null) return; // cancelled
    setDeviceName(n);
    renderChrome();
    toast(`Progress profile: ${deviceName()} — this browser only`);
  });
  const imp = $("#importFile");
  $("#importBtn")?.addEventListener("click", () => imp?.click());
  imp?.addEventListener("change", () => { if (imp.files?.[0]) importProgress(imp.files[0]); imp.value = ""; });
}
async function boot() {
  if (location.protocol === "file:") return; // inline hint already shown
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
  }
  bind();
  try {
    await initState();
  } catch (e) {
    showLoadError(e);
    return;
  }
  renderChrome();
  renderRoute();
  // Optional cross-device sync: inert without /sync-config.json + token.
  // If a pull merged remote progress in, re-render once with the merged state.
  initSync().then((pulled) => { if (pulled) renderRoute(); }).catch(() => {});
}
boot();
