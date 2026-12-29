// App entry: router, sidebar, topbar wiring, theme, rescan.

import {
  state, initState, reindex, topics, topicStats, libraryStats, initTheme, toggleTheme, fmtBytes, saveProgress,
} from "./state.js";
import { api } from "./api.js";
import { toast, ringSVG, crumbsHTML } from "./ui.js";
import * as views from "./views.js";
import { cleanupWatch } from "./player.js";

const $ = (sel) => document.querySelector(sel);
const viewEl = $("#view");
const navEl = $("#topicNav");
const crumbsEl = $("#crumbs");
const statsEl = $("#libStats");
const searchInput = $("#searchInput");

// ---------- router ----------
const routes = [
  { re: /^#\/$/, run: () => views.renderHome() },
  { re: /^#\/topic\/([\w-]+)$/, run: (m) => views.renderTopic(m[1]) },
  { re: /^#\/browse\/(.+)$/, run: (m) => views.renderBrowse(decodeURIComponent(m[1])) },
  { re: /^#\/watch\/(.+)$/, run: (m) => views.renderWatch(decodeURIComponent(m[1])) },
  { re: /^#\/doc\/(.+)$/, run: (m) => views.renderDoc(decodeURIComponent(m[1])) },
  { re: /^#\/online\/([\w.\-]+)$/, run: (m) => views.renderOnline(decodeURIComponent(m[1])) },
  { re: /^#\/search(?:\?(.*))?$/, run: (m) => views.renderSearch(new URLSearchParams(m[1] || "").get("q") || "") },
];

function renderRoute() {
  cleanupWatch();
  const hash = location.hash || "#/";
  for (const r of routes) {
    const m = hash.match(r.re);
    if (m) return paint(r.run(m));
  }
  paint(views.renderHome());
}

function paint(out) {
  viewEl.innerHTML = out.html || "";
  document.title = out.title ? `${out.title} · OpenCourseware Hub` : "OpenCourseware Hub";
  crumbsEl.innerHTML = crumbsHTML(out.crumbs);
  if (out.mount) out.mount(viewEl);
  window.scrollTo({ top: 0 });
  $("#sidebar").classList.remove("open");
  if (document.activeElement === searchInput) searchInput.blur();
}

// ---------- sidebar ----------
function renderSidebar() {
  const activeId = (location.hash.match(/^#\/topic\/([\w-]+)/) || [])[1];
  navEl.innerHTML = topics()
    .map((t) => {
      const st = topicStats(t);
      return `<a class="nav-topic ${t.id === activeId ? "active" : ""}" href="#/topic/${t.id}" title="${st.videos ? st.doneVideos + "/" + st.videos + " videos · " : ""}${st.docs} docs">
        <span class="icon">${t.icon || "📚"}</span>
        <span class="label truncate">${t.name}</span>
        ${ringSVG(st.pct)}
      </a>`;
    })
    .join("");
  const lib = libraryStats();
  statsEl.innerHTML = `💾 ${lib.files} files · ${fmtBytes(lib.bytes)} · ${lib.videos} videos<br><span class="faint">catalog v${state.catalog?.version || "?"} · ${state.catalog?.updated || ""}</span>`;
}

// ---------- actions ----------
async function rescan() {
  const btn = $("#rescanBtn");
  btn.disabled = true;
  btn.textContent = "⟳ Scanning…";
  try {
    await api.rescan();
    state.manifest = await api.manifest(true);
    reindex();
    renderSidebar();
    toast(`Library rescanned: ${state.manifest.fileCount} files · ${fmtBytes(state.manifest.totalBytes)}`);
    renderRoute();
  } catch (e) {
    toast("Rescan failed: " + e.message, "err");
  } finally {
    btn.disabled = false;
    btn.textContent = "⟳ Re-scan";
  }
}

// ---------- progress backup (export / import) ----------
function exportProgress() {
  const files = Object.keys(state.progress.files || {}).length;
  const resources = Object.keys(state.progress.resources || {}).length;
  if (!files && !resources) {
    toast("Nothing to export yet — watch or complete something first", "err");
    return;
  }
  const blob = new Blob([JSON.stringify(state.progress, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ocw-progress-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`Exported ${files} file${files === 1 ? "" : "s"} + ${resources} resource${resources === 1 ? "" : "s"}`, "ok");
}

function importProgress(file) {
  const reader = new FileReader();
  reader.onload = () => {
    let data;
    try { data = JSON.parse(reader.result); }
    catch { toast("That file isn't valid JSON", "err"); return; }
    if (!data || typeof data !== "object" || (!data.files && !data.resources)) {
      toast("That doesn't look like an OpenCourseware progress backup", "err");
      return;
    }
    const nFiles = Object.keys(data.files || {}).length;
    if (!confirm(`Merge this backup (${nFiles} file entries) into your current progress?\nMatching videos will be overwritten by the backup.`)) return;
    state.progress.files = { ...(state.progress.files || {}), ...(data.files || {}) };
    state.progress.resources = { ...(state.progress.resources || {}), ...(data.resources || {}) };
    saveProgress();
    renderSidebar();
    renderRoute();
    toast(`Imported progress — ${nFiles} files`, "ok");
  };
  reader.onerror = () => toast("Could not read that file", "err");
  reader.readAsText(file);
}

function surpriseMe() {
  const vids = state.manifest.files.filter((f) => f.kind === "video");
  if (!vids.length) return;
  const unwatched = vids.filter((v) => !state.progress.files[v.path]?.done);
  const pool = unwatched.length ? unwatched : vids;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  location.hash = `#/watch/${encodeURIComponent(pick.path)}`;
}

// ---------- boot ----------
function bind() {
  window.addEventListener("hashchange", renderRoute);
  window.addEventListener("ocw:progress", renderSidebar);

  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const q = searchInput.value.trim();
      location.hash = q ? `#/search?q=${encodeURIComponent(q)}` : "#/";
      searchInput.blur();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !/input|textarea/i.test(document.activeElement?.tagName || "")) {
      e.preventDefault();
      searchInput.focus();
    }
  });

  $("#rescanBtn").addEventListener("click", rescan);
  $("#themeBtn").addEventListener("click", () => {
    const t = toggleTheme();
    toast(`${t === "dark" ? "🌙 Dark" : "☀️ Light"} theme`);
  });
  $("#exportBtn").addEventListener("click", exportProgress);
  const importFile = $("#importFile");
  $("#importBtn").addEventListener("click", () => importFile.click());
  importFile.addEventListener("change", () => {
    const f = importFile.files && importFile.files[0];
    if (f) importProgress(f);
    importFile.value = "";
  });
  $("#menuBtn").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
  // "🎲 Surprise me" (home hero) — delegated, since the button re-renders with the view
  document.addEventListener("click", (e) => { if (e.target.closest("#surpriseBtn")) surpriseMe(); });
}

async function boot() {
  initTheme();
  try {
    await initState();
  } catch (e) {
    viewEl.innerHTML = views.render404("Hub failed to load").html;
    toast("Could not load catalog/manifest: " + e.message, "err", 6000);
    return;
  }
  bind();
  renderSidebar();
  renderRoute();
}

boot();