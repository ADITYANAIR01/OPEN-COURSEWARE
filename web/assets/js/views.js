// View renderers (v2 design): Home rails, topic hero, browse, watch (player.js), doc, online, progress, search.

import {
  state, topics, topicById, resourceById, ownerResource,
  filesUnder, videosUnder, docsUnder, nat, topicStats,
  continueWatching, fileProgress, markFile, markResource, searchAll,
  fmtBytes, fmtTime, relTime,
  watchedFiles, inProgress, completedWatched, lessonInfo, resumeCandidate,
  recentTopic, activityMap, watchTotals, streakDays,
} from "./state.js";
import { mediaUrl, ytEmbed, ytUrl } from "./api.js";
import {
  toast, kindIcon, KIND_LABEL, dispName, isTexty,
  accessBadge, mediaBadges, emptyState, esc, thumbImg,
} from "./ui.js";
import { mountWatch } from "./player.js";
import { toggleNotes } from "./notes.js";

const enc = encodeURIComponent;
const watchHref = (f) => `#/watch/${enc(f.path)}`;
const docHref = (f) => `#/doc/${enc(f.path)}`;
const browseHref = (p) => `#/browse/${enc(p)}`;
const hue = (t) => ((t.order || 1) * 47) % 360;
const grad = (t, a = .85) => `background:linear-gradient(120deg,hsl(${hue(t)} 72% 34% / ${a}),hsl(${(hue(t) + 55) % 360} 78% 22% / ${a})),#151515`;
const thumbGrad = (seedPath) => {
  let h = 0; for (const ch of String(seedPath)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `background:linear-gradient(135deg,hsl(${h} 60% 26%),hsl(${(h + 60) % 360} 65% 14%))`;
};

function topicStarted(t) {
  const prefixes = (t.resources || []).map((r) => r.localPath).filter(Boolean);
  if (!prefixes.length) return false;
  return Object.keys(state.progress.files).some(
    (p) => state.byPath.has(p) && prefixes.some((pre) => p.startsWith(pre + "/")));
}
function firstPlayable(prefix) {
  const vids = videosUnder(prefix);
  let best = null;
  for (const v of vids) { const p = fileProgress(v.path); if (p?.ts && (!best || (fileProgress(best.path)?.ts || 0) < p.ts)) best = v; }
  return best || vids[0] || null;
}
function firstDoc(prefix) { const d = docsUnder(prefix); return d.find((f) => f.kind === "pdf") || d[0] || null; }
function localStats(prefix) {
  const vids = videosUnder(prefix), docs = docsUnder(prefix);
  return { vids, docs, bytes: [...vids, ...docs].reduce((s, f) => s + f.size, 0) };
}
const pctOf = (e) => (e?.dur && e?.t ? Math.min(100, Math.round((e.t / e.dur) * 100)) : 0);

function videoCard(entry) {
  const f = entry.file || entry;
  const p = fileProgress(f.path) || {};
  const dur = entry.dur ?? p.dur ?? f.dur, pct = pctOf({ t: entry.t ?? p.t, dur });
  const li = lessonInfo(f.path);
  const own = ownerResource(f.path);
  return `<a class="vcard" href="${watchHref(f)}" title="${esc(dispName(f))}">
    <div class="thumb" style="${thumbGrad(f.path)}">${thumbImg(f)}<span class="pglyph">▶</span>
      ${dur ? `<span class="dur">${fmtTime(dur)}</span>` : ""}
      ${pct ? `<span class="prog"><i style="width:${pct}%"></i></span>` : ""}</div>
    <div class="vt">${esc(dispName(f))}</div>
    <div class="vm">${esc(own?.res?.provider || own?.topic?.name || f.provider || "")}${li.total > 1 ? ` · Lesson ${li.idx}/${li.total}` : ""} · ${relTime(entry.ts ?? p.ts)}${p.done ? " · ✓ done" : ""}</div>
  </a>`;
}
function rail(title, entries) {
  if (!entries.length) return "";
  return `<div class="rail-head"><h2>${esc(title)}</h2><span class="count">${entries.length}</span></div>
    <div class="rail">${entries.map(videoCard).join("")}</div>`;
}

function resourceCard(t, r) {
  const icon = r.media === "video" ? "🎬" : r.media === "book" ? "📚" : r.media === "notebook" ? "📓" : r.media === "interactive" ? "🕹️" : r.media === "tool" ? "🔧" : "📄";
  let meta = "", actions = [];
  if (r.localPath) {
    const st = localStats(r.localPath);
    meta = (st.vids.length || st.docs.length)
      ? `<div class="badges"><span class="badge">🎬 ${st.vids.length} videos</span><span class="badge">📄 ${st.docs.length} files</span><span class="badge">${fmtBytes(st.bytes)}</span></div>`
      : `<div class="xs faint">queued / downloading…</div>`;
    const play = firstPlayable(r.localPath), doc = firstDoc(r.localPath);
    if (play) actions.push(`<a class="btn btn-primary btn-sm" href="${watchHref(play)}">▶ Watch</a>`);
    if (r.embed) actions.push(`<a class="btn btn-sm" href="#/online/${enc(r.id)}">▶ 1080p stream</a>`);
    if (doc && doc.kind !== "archive") actions.push(`<a class="btn btn-sm" href="${docHref(doc)}">📖 ${doc.kind === "pdf" ? "PDF" : "Open file"}</a>`);
    actions.push(`<a class="btn btn-ghost btn-sm" href="${browseHref(r.localPath)}">🗂 Files</a>`);
  } else {
    if (r.embed) actions.push(`<a class="btn btn-primary btn-sm" href="#/online/${enc(r.id)}">▶ Stream 1080p</a>`);
    if (r.providerUrl) actions.push(`<a class="btn btn-sm" href="${esc(r.providerUrl)}" target="_blank" rel="noopener">↗ Official site</a>`);
  }
  const play = r.localPath ? firstPlayable(r.localPath) : null;
  return `<div class="res-card" data-covers="${esc((r.covers || []).join("|"))}">
    <div class="rhead"><span class="ricon">${icon}</span>
      <div class="grow"><h3>${play ? `<a href="${watchHref(play)}">${esc(r.title)}</a>` : esc(r.title)}</h3>
      <div class="prov">${r.providerUrl && !play ? `<a href="${esc(r.providerUrl)}" target="_blank" rel="noopener">${esc(r.provider)}</a>` : esc(r.provider)}</div></div>
      ${accessBadge(r)}</div>
    ${mediaBadges(r)}${meta}
    <p class="notes">${esc(r.notes || "")}</p>
    ${(r.covers || []).length ? `<div class="badges">${(r.covers || []).slice(0, 8).map((c) => `<span class="badge">${esc(c)}</span>`).join("")}</div>` : ""}
    <div class="ractions">${actions.join("")}</div></div>`;
}

// ---------- HOME ----------
// Learner-first home (iteration 11): ONE actionable hero — resume if progress exists,
// otherwise a "Start here" card (flagship course, lesson 1) — plus a single merged
// "Jump back in" rail and de-cluttered topic cards. Library stats/catalog version live
// in the footer; % + progress bars + syllabus-mapping meta only appear once a topic
// has actually been started, so a new user never faces a wall of "0% covered".
export function renderHome() {
  const ts = topics();
  const resume = resumeCandidate();

  // Merged "Jump back in": in-progress first, then recently watched, deduped, capped.
  const seen = new Set();
  const jump = [];
  for (const x of [...continueWatching(12), ...watchedFiles(12)]) {
    if (!x?.file || (resume && x.file.path === resume.file.path) || seen.has(x.file.path)) continue;
    seen.add(x.file.path);
    jump.push(x);
    if (jump.length >= 12) break;
  }
  const hasHistory = !!(resume || jump.length);
  const allWatched = Object.keys(state.progress.files).filter((p) => state.byPath.has(p)).length;
  const rt = allWatched >= 5 ? recentTopic() : null; // recommendation rail only after 5+ touches
  const because = rt ? watchedFiles(30).filter((x) => ownerResource(x.file.path)?.topic?.id === rt.id).slice(0, 10) : [];

  // "Start here": the local course with the most lessons (the flagship) → its lesson 1.
  let best = null;
  for (const t of ts) for (const r of t.resources || []) {
    if (!r.localPath) continue;
    const vids = videosUnder(r.localPath);
    if (vids.length && (!best || vids.length > best.vids.length)) best = { topic: t, res: r, vids };
  }
  const startFile = best?.vids[0] || null;

  const heroHTML = resume ? `
    <a class="big-continue" href="${watchHref(resume.file)}">
      <div class="bc-thumb" style="${thumbGrad(resume.file.path)}">${thumbImg(resume.file)}<span class="play">▶</span></div>
      <div class="bc-body">
        <div class="bc-kick">Continue ${resume.total > 1 ? `· Lesson ${resume.idx} of ${resume.total}` : ""}</div>
        <div class="bc-title">${esc(dispName(resume.file))}</div>
        <div class="bc-meta">${fmtTime(resume.t)} of ${fmtTime(resume.dur)} · ${pctOf(resume)}% watched · ${relTime(resume.ts)}</div>
        <div class="pbar"><i style="width:${pctOf(resume)}%"></i></div>
        <div><span class="btn btn-primary btn-sm">▶ Resume</span></div>
      </div></a>`
    : startFile ? `
    <a class="big-continue" href="${watchHref(startFile)}">
      <div class="bc-thumb" style="${thumbGrad(startFile.path)}">${thumbImg(startFile)}<span class="play">▶</span></div>
      <div class="bc-body">
        <div class="bc-kick">Start here</div>
        <div class="bc-title">${esc(best.res.title)}</div>
        <div class="bc-meta">${esc(best.topic.name)} · Lesson 1 of ${best.vids.length} · free, offline, no sign-up</div>
        <div><span class="btn btn-primary btn-sm">▶ Start lesson 1</span></div>
      </div></a>` : "";

  const topicsHTML = ts.map((t) => {
    const st = topicStats(t);
    const started = topicStarted(t);
    const showPct = started && st.pct > 0; // a 0%-wide bar is noise; hide until something is done
    return `<a class="topic-card" href="${`#/topic/${enc(t.id)}`}">
      <div class="tc-hero" style="${grad(t)}"><span class="big">${t.icon || "📚"}</span>${showPct ? `<span class="pct">${st.pct}%</span>` : ""}</div>
      <div class="tc-body"><h3>${esc(t.name)}</h3><p class="blurb">${esc(t.blurb || "")}</p>
        ${showPct ? `<div class="pbar"><i style="width:${st.pct}%"></i></div>` : ""}
        <div class="meta">${started
          ? `${st.videos ? `🎬 ${st.videos} · ` : ""}📄 ${st.docs} · 🌐 ${st.online} online${t.cwhSection ? ` · 🎯 ${esc(t.cwhSection)}` : ""}`
          : st.videos ? `🎬 ${st.videos} videos · ▶ Start` : `🌐 ${st.online} free online resources`}</div>
      </div></a>`;
  }).join("");

  return {
    title: "Home", crumbs: [{ label: "Home" }],
    html: `
    <div class="home-head">
      <h1>${hasHistory ? "Keep" : "Start"} <em>learning</em>.</h1>
      ${hasHistory ? "" : startFile
        ? `<p>Free, offline, no sign-ups — ${ts.length} topics from Excel to AI tools. Start with the card below, or browse by topic.</p>`
        : `<p>Free, offline, no sign-ups — ${ts.length} topics from Excel to AI tools. Pick a topic below to begin.</p>`}
      ${heroHTML}
    </div>
    ${rail("Jump back in", jump)}
    ${because.length > 1 ? rail(`Because you started ${rt.name}`, because) : ""}
    <div class="sec-title"><h2>Browse topics</h2><span class="count">${ts.length} topics</span></div>
    <div class="topic-grid">${topicsHTML}</div>`,
  };
}

// ---------- TOPIC ----------
export function renderTopic(id) {
  const t = topicById(id);
  if (!t) return render404("Topic not found");
  const st = topicStats(t);
  const downloaded = (t.resources || []).filter((r) => r.localPath);
  const online = (t.resources || []).filter((r) => !r.localPath);
  const subs = t.subtopics || [];
  const coverCount = (sub) => (t.resources || []).filter((r) => (r.covers || []).includes(sub)).length;
  let leftSec = 0, known = 0;
  for (const r of t.resources || []) {
    if (!r.localPath) continue;
    for (const v of videosUnder(r.localPath)) {
      const p = fileProgress(v.path);
      const d = p?.dur || v.dur;
      if (!p?.done && d) { leftSec += Math.max(0, d - (p?.t || 0)); known++; }
    }
  }
  return {
    title: t.name,
    crumbs: [{ label: "Home", href: "#/" }, { label: t.name }],
    html: `
    <section class="topic-hero" style="${grad(t)}">
      <div class="ghost">${t.icon || "📚"}</div>
      <h1>${esc(t.name)}</h1>
      <p class="blurb">${esc(t.blurb || "")}</p>
      ${t.cwhSection ? `<div class="mapto">🎯 Covers commercial-syllabus section: <b>${esc(t.cwhSection)}</b></div>` : ""}
      <div class="statstrip">
        <div class="sp"><b>${st.pct}%</b><span>covered</span></div>
        <div class="sp"><b>${st.doneVideos}/${st.videos || 0}</b><span>videos done</span></div>
        <div class="sp"><b>${st.docs}</b><span>docs / files</span></div>
        <div class="sp"><b>${fmtBytes(st.bytes)}</b><span>downloaded</span></div>
        <div class="sp"><b>${known ? fmtTime(leftSec) : "—"}</b><span>time left (known)</span></div>
      </div>
    </section>
    <div class="pbar mt2" style="height:8px"><i style="width:${st.pct}%"></i></div>
    <div class="sec-title"><h2>What you'll cover</h2><span class="count">click to highlight covering resources</span></div>
    <div class="learn-grid">${subs.map((s) => {
      const n = coverCount(s);
      return `<div class="li ${n ? "" : "none"}"><span class="ck">${n ? "✓" : "✖"}</span><span class="grow">${esc(s)}</span>
        <button class="chip cnt" data-cov="${esc(s)}" title="${n ? n + " resource(s)" : "no coverage"}">${n || "–"}</button></div>`;
    }).join("")}</div>
    ${downloaded.length ? `<div class="sec-title"><h2>⬇ Downloaded — offline</h2><span class="count">${downloaded.length} resources</span></div>
      <div class="res-list">${downloaded.map((r) => resourceCard(t, r)).join("")}</div>` : ""}
    ${online.length ? `<div class="sec-title"><h2>🌐 Online — free, no login</h2><span class="count">${online.length} resources</span></div>
      <div class="res-list">${online.map((r) => resourceCard(t, r)).join("")}</div>` : ""}
    ${!downloaded.length && !online.length ? emptyState("🕳️", "No resources yet", "Add some in catalog/catalog.json") : ""}`,
    mount(el) {
      el.querySelectorAll("[data-cov]").forEach((ch) => ch.addEventListener("click", () => {
        const li = ch.closest(".li"), was = li.classList.contains("active");
        el.querySelectorAll(".learn-grid .li").forEach((x) => x.classList.remove("active"));
        el.querySelectorAll(".res-card").forEach((x) => { x.style.opacity = ""; x.style.outline = ""; });
        if (was) return;
        li.classList.add("active");
        const sub = ch.dataset.cov;
        el.querySelectorAll(".res-card").forEach((x) => {
          if ((x.dataset.covers || "").split("|").includes(sub)) x.style.outline = "2px solid var(--accent)";
          else x.style.opacity = ".35";
        });
      }));
    },
  };
}

// ---------- BROWSE ----------
export function renderBrowse(prefix) {
  const all = filesUnder(prefix).sort(nat);
  if (!all.length) return {
    title: "Folder", crumbs: [{ label: "Home", href: "#/" }, { label: "Browser" }],
    html: emptyState("🗂️", "Nothing here yet", "Files appear as downloads finish — then hit ⟳ Re-scan.", `<button class="btn btn-sm" onclick="location.reload()">⟳ Reload</button>`),
  };
  const own = ownerResource(prefix + "/x") || ownerResource(prefix);
  const title = own ? own.res.title : prefix.split("/").pop();
  const groups = {};
  for (const f of all) (groups[f.kind] ||= []).push(f);
  const order = ["video", "pdf", "book", "notebook", "archive", "data", "code", "doc", "image", "other"];
  const bytes = all.reduce((s, f) => s + f.size, 0);
  const sections = order.filter((k) => groups[k]).map((k) => `
    <div class="fgroup"><h4>${kindIcon(k)} ${KIND_LABEL[k] || k} (${groups[k].length})</h4>
    ${groups[k].map((f) => {
      const done = fileProgress(f.path)?.done;
      const href = f.kind === "video" ? watchHref(f) : docHref(f);
      const rel = f.path.startsWith(prefix + "/") ? f.path.slice(prefix.length + 1) : f.path;
      const cut = rel.lastIndexOf("/");
      let parent = cut > -1 ? rel.slice(0, cut) : "";
      if (parent) {
        const segs = parent.split("/");
        if (["videos", "video", "materials"].includes(segs[segs.length - 1].toLowerCase())) segs.pop();
        parent = segs.join("/");
      }
      return `<a class="filerow2" href="${href}"><span class="fk">${kindIcon(f.kind)}</span>
        <span class="fn truncate" title="${esc(f.path)}">${esc(dispName(f))}${parent ? ` <span class="faint xs mono">${esc(parent)}</span>` : ""}</span>
        ${done ? `<span class="done-dot"></span>` : ""}<span class="fs">${fmtBytes(f.size)}</span></a>`;
    }).join("")}</div>`).join("");
  return {
    title,
    crumbs: [{ label: "Home", href: "#/" }, ...(own ? [{ label: own.topic.name, href: `#/topic/${enc(own.topic.id)}` }] : []), { label: title }],
    html: `<div class="row between wrap mb3"><div><h1 style="font-size:30px">${esc(title)}</h1><div class="faint small mono mt1">${esc(prefix)}</div></div>
      <div class="row wrap"><span class="badge">${all.length} files</span><span class="badge">${fmtBytes(bytes)}</span>
      ${own?.res?.embed ? `<a class="btn btn-primary btn-sm" href="#/online/${enc(own.res.id)}">▶ 1080p</a>` : ""}</div></div>
    ${prefix.includes("/materials") ? `<div class="banner mb3">🗜️ Course ZIP contents — run <b>scripts/extract.sh</b> to unpack into browsable folders.</div>` : ""}${sections}`,
  };
}

// ---------- WATCH ----------
export function renderWatch(path) {
  const f = state.byPath.get(path) || null;
  if (!f) return {
    title: "Not found", crumbs: [{ label: "Home", href: "#/" }, { label: "Missing file" }],
    html: emptyState("🎬", "File not in library yet", "Downloads may still be running — re-scan and try again.", `<button class="btn btn-sm" onclick="location.reload()">⟳ Reload</button>`),
  };
  const own = ownerResource(path);
  return {
    title: dispName(f),
    crumbs: [{ label: "Home", href: "#/" }, ...(own ? [{ label: own.topic.name, href: `#/topic/${enc(own.topic.id)}` }] : []), { label: dispName(f) }],
    html: "", mount: (el) => mountWatch(el, f, own),
  };
}

// ---------- DOC ----------
// PDF viewer: vendored pdf.js (web/assets/vendor/pdfjs/, Apache-2.0) with
// lazy per-page rendering (IntersectionObserver) so 300-page textbooks stay
// fluid. Falls back to the browser's native iframe viewer on any failure.
async function mountPdf(el, f) {
  const host = el.querySelector("#pdfHost");
  if (!host) return;
  const info = el.querySelector("#pdfInfo"), pageLbl = el.querySelector("#pdfPage");
  const fallback = () => {
    if (host.isConnected) host.innerHTML = `<iframe class="docframe" src="${mediaUrl(f.path)}" title="${esc(f.name)}"></iframe>`;
  };
  let pdfjs;
  try { pdfjs = await import("/assets/vendor/pdfjs/pdf.min.mjs"); } catch { fallback(); return; }
  pdfjs.GlobalWorkerOptions.workerSrc = "/assets/vendor/pdfjs/pdf.worker.min.mjs";
  let doc;
  try { doc = await pdfjs.getDocument({ url: mediaUrl(f.path) }).promise; } catch { fallback(); return; }
  if (!host.isConnected) return;
  info.textContent = `${doc.numPages} pages · scroll to read (pages render as you approach them)`;
  const first = await doc.getPage(1);
  const baseVp = first.getViewport({ scale: 1 });
  host.innerHTML = "";
  const holders = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const d = document.createElement("div");
    d.className = "pdf-page";
    d.dataset.page = String(i);
    d.style.aspectRatio = `${baseVp.width} / ${baseVp.height}`;
    host.appendChild(d);
    holders.push(d);
  }
  const renderPage = async (n) => {
    const holder = holders[n - 1];
    if (!holder || holder.dataset.done) return;
    holder.dataset.done = "1";
    try {
      const page = await doc.getPage(n);
      const w = holder.clientWidth || host.clientWidth || 800;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const vp = page.getViewport({ scale: (w * dpr) / baseVp.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      holder.replaceChildren(canvas);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
    } catch { holder.textContent = `Page ${n} failed to render`; }
  };
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { renderPage(Number(e.target.dataset.page)); io.unobserve(e.target); }
  }, { rootMargin: "900px" });
  holders.forEach((h) => io.observe(h));
  let cur = 1;
  const go = (n) => {
    cur = Math.max(1, Math.min(doc.numPages, n));
    if (pageLbl) pageLbl.textContent = `page ${cur}/${doc.numPages}`;
    holders[cur - 1]?.scrollIntoView({ behavior: "smooth", block: "start" });
    renderPage(cur);
  };
  if (pageLbl) pageLbl.textContent = `page 1/${doc.numPages}`;
  el.querySelector("#pdfPrev")?.addEventListener("click", () => go(cur - 1));
  el.querySelector("#pdfNext")?.addEventListener("click", () => go(cur + 1));
}

export function renderDoc(path) {
  const f = state.byPath.get(path) || null;
  if (!f) return { title: "Not found", crumbs: [{ label: "Home", href: "#/" }], html: emptyState("📄", "File not found", "It may still be downloading.") };
  const own = ownerResource(path);
  const crumbs = [{ label: "Home", href: "#/" }, ...(own ? [{ label: own.topic.name, href: `#/topic/${enc(own.topic.id)}` }] : []), { label: dispName(f) }];
  const tools = `<div class="row wrap mb2">
      <a class="btn btn-sm" href="${mediaUrl(f.path)}" download>⬇ Download (${fmtBytes(f.size)})</a>
      <a class="btn btn-sm btn-ghost" href="${mediaUrl(f.path)}" target="_blank" rel="noopener">↗ New tab</a>
      <button class="btn btn-sm" data-doc-done="${enc(f.path)}">✔ Toggle complete</button>
      <button class="btn btn-sm btn-ghost" id="docNotesBtn">📝 Notes</button></div>`;
  const mount = (el) => { mountDocDone(el); el.querySelector("#docNotesBtn")?.addEventListener("click", () => toggleNotes(f.path)); };
  if (f.kind === "pdf") return {
    title: dispName(f), crumbs,
    html: `${tools}<div class="row wrap mb2"><span class="muted small" id="pdfInfo">Loading PDF…</span><span class="grow"></span><button class="btn btn-sm" id="pdfPrev">← Prev</button><button class="btn btn-sm" id="pdfNext">Next →</button><span class="muted small" id="pdfPage"></span></div><div class="pdf-host" id="pdfHost"></div>`,
    mount(el) { mount(el); mountPdf(el, f); },
  };
  if (["html", "htm"].includes(f.ext)) return { title: dispName(f), crumbs, html: `${tools}<iframe class="docframe" sandbox="allow-scripts allow-modals" src="${mediaUrl(f.path)}" title="${esc(f.name)}"></iframe>`, mount };
  if (f.kind === "image") return { title: dispName(f), crumbs, html: `${tools}<img src="${mediaUrl(f.path)}" alt="${esc(f.name)}" style="border-radius:16px;border:1px solid var(--line)">`, mount };
  if (isTexty(f) && f.size < 3000000) return {
    title: dispName(f), crumbs, html: `${tools}<pre class="codeview" id="docText">loading…</pre>`,
    mount(el) {
      mount(el);
      fetch(mediaUrl(f.path)).then((r) => r.text()).then((text) => {
        if (f.ext === "ipynb") {
          try { const nb = JSON.parse(text); text = (nb.cells || []).map((c) => `── ${String(c.cell_type).toUpperCase()} ${"─".repeat(24)}\n${Array.isArray(c.source) ? c.source.join("") : c.source || ""}`).join("\n\n") || text; } catch { /* raw */ }
        }
        el.querySelector("#docText").textContent = text;
      }).catch(() => { el.querySelector("#docText").textContent = "(failed to load — use Download)"; });
    },
  };
  const hint = ["zip", "epub", "mobi", "rar", "7z"].includes(f.ext) ? `<div class="banner mt3">🗜️ Archives can't preview in-browser. Download it, or run <b>scripts/extract.sh</b>.</div>` : "";
  return {
    title: dispName(f), crumbs, mount,
    html: `${tools}<div class="empty"><div class="big">${kindIcon(f.kind)}</div><h3>${esc(dispName(f))}</h3>
      <p class="faint small mono mt1">${esc(f.path)}</p>
      <div class="mt3"><a class="btn btn-primary" href="${mediaUrl(f.path)}" download>⬇ Download ${fmtBytes(f.size)}</a></div>${hint}</div>`,
  };
}
function mountDocDone(el) {
  const btn = el.querySelector("[data-doc-done]"); if (!btn) return;
  const path = decodeURIComponent(btn.dataset.docDone);
  const paint = () => { const d = fileProgress(path)?.done; btn.classList.toggle("btn-primary", !!d); btn.textContent = d ? "✔ Completed" : "✔ Toggle complete"; };
  btn.addEventListener("click", () => { markFile(path, { done: !fileProgress(path)?.done }); paint(); toast(fileProgress(path)?.done ? "Marked complete" : "Marked incomplete"); window.dispatchEvent(new CustomEvent("ocw:progress")); });
  paint();
}

// ---------- ONLINE ----------
export function renderOnline(rid) {
  const found = resourceById(rid);
  if (!found) return render404("Resource not found");
  const { topic: t, res: r } = found;
  const crumbs = [{ label: "Home", href: "#/" }, { label: t.name, href: `#/topic/${enc(t.id)}` }, { label: r.title }];
  if (!r.embed) return {
    title: r.title, crumbs, mount: mountResDone,
    html: `<div class="empty"><div class="big">🌐</div><h2>${esc(r.title)}</h2>
      <p class="muted mt2" style="max-width:62ch;margin-inline:auto">${esc(r.notes || "")}</p>
      <div class="mt3 row" style="justify-content:center"><a class="btn btn-primary" href="${esc(r.providerUrl)}" target="_blank" rel="noopener">↗ Open ${esc(r.provider)}</a>
      <button class="btn" data-res-done="${enc(r.id)}">✔ Toggle complete</button></div>
      <p class="xs faint mt2">${r.noLogin ? "No login required · " : ""}${esc(r.license || "")}</p></div>`,
  };
  return {
    title: r.title, crumbs, mount: mountResDone,
    html: `<div class="mb3"><h1 style="font-size:26px">${esc(r.title)}</h1>
        <div class="muted small mt1">${esc(r.provider)} · ${esc(r.embed.provider || "")}${r.embed.quality ? " · up to " + esc(r.embed.quality) : ""}</div>
      <div class="row wrap mt2"><button class="btn btn-sm" data-res-done="${enc(r.id)}">✔ Toggle complete</button>
      <a class="btn btn-sm btn-ghost" href="${ytUrl(r.embed)}" target="_blank" rel="noopener">↗ YouTube</a>
      <a class="btn btn-sm btn-ghost" href="#/topic/${enc(t.id)}">↩ ${esc(t.name)}</a></div></div>
    <div class="embed-box"><div class="frame169"><iframe src="${ytEmbed(r.embed)}" title="${esc(r.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div></div>
    ${r.community ? `<div class="banner mt3">⚠️ <b>Community content</b> — not the vendor/author's official channel.</div>` : ""}
    <p class="muted small mt3" style="max-width:90ch">${esc(r.notes || "")}</p>`,
  };
}
function mountResDone(el) {
  const btn = el.querySelector("[data-res-done]"); if (!btn) return;
  const id = decodeURIComponent(btn.dataset.resDone);
  const paint = () => { const d = state.progress.resources[id]?.done; btn.classList.toggle("btn-primary", !!d); btn.textContent = d ? "✔ Completed" : "✔ Toggle complete"; };
  btn.addEventListener("click", () => { markResource(id, { done: !state.progress.resources[id]?.done }); paint(); toast("Progress saved"); window.dispatchEvent(new CustomEvent("ocw:progress")); });
  paint();
}

// ---------- PROGRESS ----------
function heatmapHTML() {
  const map = activityMap(), weeks = 18;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setDate(start.getDate() - start.getDay() - (weeks - 1) * 7); // Sunday of current week, back (weeks-1) weeks; trailing future cells hidden
  const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  let cells = "", total = 0;
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const n = map.get(key(d)) || 0; total += n;
    const lvl = n === 0 ? "" : n === 1 ? "l1" : n <= 3 ? "l2" : n <= 6 ? "l3" : "l4";
    cells += `<i class="${lvl}${d > today ? " future" : ""}" title="${key(d)}: ${n}"></i>`;
  }
  return `<div class="heat-card"><div class="row between wrap"><h3>Activity — last ${weeks} weeks</h3>
    <span class="muted small">🔥 <b style="color:var(--text)">${streakDays()} day streak</b> · ${total} ${total === 1 ? "activity" : "activities"} · hover a cell</span></div>
    <div class="heat-wrap"><div class="heat">${cells}</div></div></div>`;
}
function prow(entry) {
  const f = entry.file, pct = pctOf(entry), li = lessonInfo(f.path), own = ownerResource(f.path);
  return `<div class="prow3"><span class="pk">${kindIcon(f.kind)}</span>
    <div class="pm"><div class="pt" title="${esc(dispName(f))}">${esc(dispName(f))}</div>
    <div class="ps">${li.total > 1 ? `Lesson ${li.idx}/${li.total} · ` : ""}${esc(own?.topic?.name || f.topic)} · ${fmtTime(entry.t || 0)}${(entry.dur || f.dur) ? " / " + fmtTime(entry.dur || f.dur) : ""} · ${relTime(entry.ts)}</div></div>
    <span class="pbar"><i style="width:${entry.done ? 100 : pct}%"></i></span><span class="pp">${entry.done ? "100%" : pct + "%"}</span>
    <a class="btn btn-sm ${entry.done ? "btn-ghost" : "btn-primary"}" href="${watchHref(f)}">${entry.done ? "↺ Rewatch" : "▶ Resume"}</a></div>`;
}
export function renderProgress() {
  const totals = watchTotals(), inP = inProgress(), done = completedWatched();
  const byTopic = topics().map((t) => ({ t, st: topicStats(t) })).sort((a, b) => b.st.pct - a.st.pct);
  const rowsIn = inP.length ? inP.map(prow).join("") : `<p class="muted small">Nothing in progress yet — press ▶ on any video and partially-watched lectures appear here.</p>`;
  const rowsDone = done.length ? done.map(prow).join("") : `<p class="muted small">No completed videos yet. Finish a lecture (92% counts) and it lands here.</p>`;
  const rowsTopic = byTopic.map(({ t, st }) => `<a class="prow3" href="#/topic/${enc(t.id)}">
      <span class="pk">${t.icon || "📚"}</span>
      <div class="pm"><div class="pt">${esc(t.name)}</div><div class="ps">${st.doneVideos}/${st.videos || 0} videos done · ${st.docs} docs · ${st.online} online</div></div>
      <span class="pbar"><i style="width:${st.pct}%"></i></span><span class="pp">${st.pct}%</span></a>`).join("");
  // Download-status: catalog "downloaded" resources with zero files in the
  // manifest (expected counts aren't catalogued — presence is the signal).
  const missing = topics().flatMap((t) => (t.resources || [])
    .filter((r) => r.access === "downloaded" && r.localPath && !filesUnder(r.localPath).length)
    .map((r) => ({ t, r })));
  const missingHTML = missing.length ? `<div class="heat-card"><h3>⬇ Downloaded in catalog, absent in library (${missing.length})</h3>
    <p class="muted small mt1">These resources are catalogued as downloaded but have no files in the current library index — fetch them (see docs/SOURCES.md) or ignore if this deployment is cloud-only.</p>
    ${missing.map(({ t, r }) => `<div class="prow3"><span class="pk">⬇</span><div class="pm"><div class="pt">${esc(r.title)}</div><div class="ps">${esc(t.name)} · ${esc(r.provider)} · <span class="mono">${esc(r.localPath)}</span></div></div><a class="btn btn-sm btn-ghost" href="#/topic/${enc(t.id)}">Open topic</a></div>`).join("")}</div>` : "";
  return {
    title: "My progress", crumbs: [{ label: "Home", href: "#/" }, { label: "My progress" }],
    html: `<h1 style="font-size:34px">My progress</h1>
    <p class="muted small mt1">Derived only from this device's local watch history. No account, no invented stats.</p>
    <div class="kpis">
      <div class="kpi"><b>${totals.minutes >= 60 ? `${Math.floor(totals.minutes / 60)}h ${totals.minutes % 60}m` : `${totals.minutes}m`}</b><span>recorded watch time</span></div>
      <div class="kpi"><b>${totals.doneVids}</b><span>videos completed</span></div>
      <div class="kpi"><b>${totals.partial}</b><span>in progress</span></div>
      <div class="kpi"><b>${totals.resourcesDone}</b><span>online done</span></div>
      <div class="kpi"><b>${streakDays()}🔥</b><span>day streak</span></div>
    </div>
    ${heatmapHTML()}
    <div class="ptabs" id="ptabs">
      <button class="ptab active" data-tab="in">In progress (${inP.length})</button>
      <button class="ptab" data-tab="done">Completed (${done.length})</button>
      <button class="ptab" data-tab="topic">By topic</button>
    </div>
    <div data-pane="in">${rowsIn}</div><div data-pane="done" class="hidden">${rowsDone}</div><div data-pane="topic" class="hidden">${rowsTopic}</div>
    ${missingHTML}`,
    mount(el) {
      el.querySelectorAll(".ptab").forEach((tab) => tab.addEventListener("click", () => {
        el.querySelectorAll(".ptab").forEach((x) => x.classList.remove("active")); tab.classList.add("active");
        el.querySelectorAll("[data-pane]").forEach((p) => p.classList.toggle("hidden", p.dataset.pane !== tab.dataset.tab));
      }));
    },
  };
}

// ---------- SEARCH ----------
export function renderSearch(q) {
  const { resources, files } = searchAll(q);
  if (!q.trim()) return { title: "Search", crumbs: [{ label: "Search" }], html: emptyState("🔍", "Search the hub", "Type a topic, course, provider or file name.") };
  const resRows = resources.map(({ topic: t, res: r }) => {
    const href = r.localPath ? (firstPlayable(r.localPath) ? watchHref(firstPlayable(r.localPath)) : browseHref(r.localPath)) : (r.embed ? `#/online/${enc(r.id)}` : esc(r.providerUrl || "#/"));
    const ext = r.localPath ? "" : ` target="_blank" rel="noopener"`;
    const cat = `${r.localPath ? "downloaded" : "online"} ${r.embed || r.media === "video" ? "videos" : ""}`;
    return `<a class="search-row" data-cat="${cat}" href="${href}"${ext}><span class="sk2">${r.embed || r.media === "video" ? "🎬" : r.localPath ? "⬇" : "🌐"}</span>
      <span class="grow"><span class="st2">${esc(r.title)}</span><br><span class="sm2">${esc(t.name)} · ${esc(r.provider)} · ${(r.covers || []).slice(0, 3).map(esc).join(", ")}</span></span></a>`;
  }).join("");
  const fileRows = files.map((f) => {
    const p = fileProgress(f.path), un = !p?.done && !(p?.t > 5);
    const cat = `${f.kind === "video" ? "videos" : "docs"} downloaded ${un ? "unwatched" : ""}`;
    return `<a class="search-row" data-cat="${cat}" href="${f.kind === "video" ? watchHref(f) : docHref(f)}"><span class="sk2">${kindIcon(f.kind)}</span>
      <span class="grow"><span class="st2 truncate" style="display:block">${esc(dispName(f))}</span><span class="sm2 mono">${esc(f.path)}</span></span>
      <span class="faint xs mono">${fmtBytes(f.size)}</span></a>`;
  }).join("");
  const chip = (f, label, n) => `<button class="chip${f === "all" ? " active" : ""}" data-f="${f}">${label} · ${n}</button>`;
  const nVid = files.filter((f) => f.kind === "video").length + resources.filter(({ res: r }) => r.embed || r.media === "video").length;
  const nUn = files.filter((f) => { const p = fileProgress(f.path); return !p?.done && !(p?.t > 5); }).length;
  return {
    title: `Search: ${q}`, crumbs: [{ label: "Home", href: "#/" }, { label: `“${q}”` }],
    html: `<h1 style="font-size:28px">Results for “${esc(q)}”</h1>
    <div class="row wrap mt2 mb2" id="searchChips">
      ${chip("all", "All", resources.length + files.length)}${chip("videos", "🎬 Videos", nVid)}
      ${chip("docs", "📄 Docs", files.filter((f) => f.kind !== "video").length)}
      ${chip("online", "🌐 Online", resources.filter(({ res: r }) => !r.localPath).length)}
      ${chip("downloaded", "⬇ Downloaded", files.length + resources.filter(({ res: r }) => r.localPath).length)}
      ${chip("unwatched", "◌ Unwatched", nUn)}</div>
    <div class="sec-title"><h2>Resources</h2><span class="count">${resources.length}</span></div>
    <div data-group="res">${resRows || `<p class="muted small">No resource matches.</p>`}</div>
    <div class="sec-title"><h2>Library files</h2><span class="count">${files.length}${files.length >= 40 ? "+" : ""}</span></div>
    <div data-group="files">${fileRows || `<p class="muted small">No file matches.</p>`}</div>
    <p class="muted small mt3 hidden" id="searchEmpty">Nothing in this filter.</p>`,
    mount(el) {
      el.querySelectorAll("#searchChips .chip").forEach((ch) => ch.addEventListener("click", () => {
        el.querySelectorAll("#searchChips .chip").forEach((x) => x.classList.remove("active")); ch.classList.add("active");
        const f = ch.dataset.f; let shown = 0;
        el.querySelectorAll(".search-row[data-cat]").forEach((row) => {
          const ok = f === "all" || (row.dataset.cat || "").split(" ").includes(f);
          row.style.display = ok ? "" : "none"; if (ok) shown++;
        });
        el.querySelector("#searchEmpty").classList.toggle("hidden", shown > 0);
        el.querySelectorAll("[data-group]").forEach((g) => {
          const any = [...g.querySelectorAll(".search-row")].some((r) => r.style.display !== "none");
          g.style.display = any ? "" : "none";
          const h = g.previousElementSibling; if (h?.classList?.contains("sec-title")) h.style.display = any ? "" : "none";
        });
      }));
    },
  };
}

export function render404(msg = "Page not found") {
  return { title: "Not found", crumbs: [{ label: "Home", href: "#/" }], html: emptyState("🧭", msg, "The library may still be downloading.", `<a class="btn btn-primary btn-sm" href="#/">← Back home</a>`) };
}
