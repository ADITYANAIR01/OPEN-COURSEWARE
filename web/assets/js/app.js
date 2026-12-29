// App entry: router, sidebar, topbar wiring, theme, rescan.

import {
  state, initState, reindex, topics, topicStats, libraryStats, initTheme, toggleTheme, fmtBytes,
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
  $("#menuBtn").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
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