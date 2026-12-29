// View renderers. Each returns { html, title, crumbs, mount?(el) }.

import {
  state, topics, topicById, resourceById, ownerResource,
  filesUnder, videosUnder, docsUnder, nat, topicStats, libraryStats,
  continueWatching, fileProgress, markFile, markResource, searchAll,
  fileByPath, fmtBytes, fmtTime, relTime,
} from "./state.js";
import { mediaUrl, ytEmbed, ytUrl, api } from "./api.js";
import {
  toast, ringSVG, kindIcon, KIND_LABEL, dispName, isTexty,
  accessBadge, mediaBadges, crumbsHTML, emptyState, esc,
} from "./ui.js";
import { mountWatch } from "./player.js";

// ---------- small helpers ----------
function localStats(prefix) {
  const vids = videosUnder(prefix);
  const docs = docsUnder(prefix);
  const bytes = [...vids, ...docs].reduce((s, f) => s + f.size, 0);
  return { vids, docs, bytes };
}

function firstPlayable(prefix) {
  const vids = videosUnder(prefix);
  if (!vids.length) return null;
  // resume the last-watched video in this prefix, else the first
  let best = null;
  for (const v of vids) {
    const p = fileProgress(v.path);
    if (p?.ts && (!best || (fileProgress(best.path)?.ts || 0) < p.ts)) best = v;
  }
  return best || vids[0];
}

function firstDoc(prefix) {
  const docs = docsUnder(prefix);
  return docs.find((f) => f.kind === "pdf") || docs[0] || null;
}

const enc = encodeURIComponent;
const watchHref = (f) => `#/watch/${enc(f.path)}`;
const docHref = (f) => `#/doc/${enc(f.path)}`;
const browseHref = (p) => `#/browse/${enc(p)}`;

function resourceCard(t, r) {
  const flagship = r.priority === 1 && t.id === "foundations";
  const icon = r.media === "video" ? "🎬" : r.media === "book" ? "📚" : r.media === "notebook" ? "📓" : r.media === "interactive" ? "🕹️" : r.media === "tool" ? "🔧" : "📄";
  let statsHTML = "";
  let actions = [];
  if (r.localPath) {
    const st = localStats(r.localPath);
    if (st.vids.length || st.docs.length) {
      statsHTML = `<div class="meta row wrap"><span>🎬 ${st.vids.length} videos</span><span>📄 ${st.docs.length} files</span><span>💾 ${fmtBytes(st.bytes)}</span></div>`;
    } else {
      statsHTML = `<div class="meta"><span class="faint">queued / downloading…</span></div>`;
    }
    const play = firstPlayable(r.localPath);
    const doc = firstDoc(r.localPath);
    if (play) actions.push(`<a class="btn btn-primary btn-sm" href="${watchHref(play)}">▶ ${st.vids.length > 1 ? "Watch course" : "Watch"}</a>`);
    if (r.embed) actions.push(`<a class="btn btn-sm" href="#/online/${enc(r.id)}" title="Official 1080p stream — no login">▶ 1080p stream</a>`);
    if (doc && doc.kind !== "archive") actions.push(`<a class="btn btn-sm" href="${docHref(doc)}">📖 Open ${doc.kind === "pdf" ? "PDF" : "file"}</a>`);
    actions.push(`<a class="btn btn-ghost btn-sm" href="${browseHref(r.localPath)}">🗂 Browse files</a>`);
  }
  if (r.access !== "downloaded") {
    if (r.embed) actions.push(`<a class="btn btn-primary btn-sm" href="#/online/${enc(r.id)}">▶ Stream 1080p</a>`);
    if (r.providerUrl) actions.push(`<a class="btn ${r.embed ? "" : "btn-primary"} btn-sm" href="${esc(r.providerUrl)}" target="_blank" rel="noopener">↗ Open official site</a>`);
  }
  const covers = (r.covers || []).join("|");
  return `<div class="card res-card hover ${flagship ? "flagship" : ""}" data-covers="${esc(covers)}">
    ${flagship ? `<span class="flagship-tag">FLAGSHIP</span>` : ""}
    <div class="head">
      <span class="picon">${icon}</span>
      <div class="grow">
        <h3>${r.localPath && firstPlayable(r.localPath) ? `<a href="${watchHref(firstPlayable(r.localPath))}">${esc(r.title)}</a>` : esc(r.title)}</h3>
        <div class="prov">${r.providerUrl ? `<a href="${esc(r.providerUrl)}" target="_blank" rel="noopener">${esc(r.provider)}</a>` : esc(r.provider)}</div>
      </div>
      ${accessBadge(r)}
    </div>
    ${mediaBadges(r)}
    ${statsHTML}
    <p class="notes">${esc(r.notes || "")}</p>
    ${(r.covers || []).length ? `<div class="badges">${(r.covers || []).slice(0, 6).map((c) => `<span class="badge">${esc(c)}</span>`).join("")}${(r.covers || []).length > 6 ? `<span class="badge">+${r.covers.length - 6}</span>` : ""}</div>` : ""}
    <div class="actions">${actions.join("")}</div>
  </div>`;
}

// ---------- HOME ----------
export function renderHome() {
  const c = state.catalog;
  const ts = topics();
  const lib = libraryStats();
  const onlineCount = ts.reduce((s, t) => s + (t.resources || []).filter((r) => r.access !== "downloaded").length, 0);
  const cw = continueWatching(6);

  const topicCards = ts.map((t) => {
    const st = topicStats(t);
    return `<a class="card tcard hover" href="#/topic/${enc(t.id)}">
      <div class="head">
        <span class="icon">${t.icon || "📚"}</span>
        <div class="grow"><h3>${esc(t.name)}</h3>
          <div class="xs faint">${st.videos ? `🎬 ${st.videos} · ` : ""}📄 ${st.docs} · 🌐 ${st.online} online</div>
        </div>
        ${ringSVG(st.pct)}
      </div>
      <p class="blurb">${esc(t.blurb || "")}</p>
      <div class="bar"><i style="width:${st.pct}%"></i></div>
      ${t.cwhSection ? `<div class="xs faint">maps to: ${esc(t.cwhSection)}</div>` : ""}
    </a>`;
  }).join("");

  const cwHTML = cw.length
    ? `<div class="section-title"><h2>▶ Continue watching</h2></div>
       <div class="grid cw-grid">${cw.map(({ file, t, dur, ts }) => `
         <a class="card cw-card hover" href="${watchHref(file)}">
           <div class="thumb">🎬</div>
           <div class="small truncate" title="${esc(dispName(file))}">${esc(dispName(file))}</div>
           <div class="pbar"><i style="width:${dur && t ? Math.min(100, (t / dur) * 100) : 0}%"></i></div>
           <div class="xs faint">${t ? fmtTime(t) : ""} ${dur ? "/ " + fmtTime(dur) : ""} · ${relTime(ts)}</div>
         </a>`).join("")}</div>`
    : "";

  return {
    title: "Home",
    crumbs: [{ label: "🏠 Home" }],
    html: `
    <div class="hero">
      <h1>Your <span class="grad">open courseware</span> hub</h1>
      <p>One centralized library: downloaded offline courses + official free streams blended seamlessly.
         Legal-only sources (CC-licensed, official vendor training). Video-first. No logins, no paywalls.</p>
      <div class="banner">🆕 Catalog <b>v${esc(c?.version || "?")}</b> · reviewed ${esc(c?.reviewedAt || "")} ·
        ${ts.length} topics · latest 2026 editions (CS50x 2026, MS Learn 2026, Tableau 2027 course) ·
        offline copies are lecture-quality — official <b>1080p streams embedded</b> where providers publish them</div>
      <div class="row wrap" style="gap:10px;margin-top:14px">
        <button class="btn btn-primary" id="surpriseBtn" title="Jump to a random lecture you haven't finished">🎲 Surprise me</button>
        <span class="muted small">a random unwatched lecture from anywhere in the library</span>
      </div>
      <div class="stats-row">
        <div class="card stat"><b>${lib.videos}</b><span>videos offline</span></div>
        <div class="card stat"><b>${lib.files}</b><span>files in library</span></div>
        <div class="card stat"><b>${fmtBytes(lib.bytes)}</b><span>library size</span></div>
        <div class="card stat"><b>${onlineCount}</b><span>online resources</span></div>
        <div class="card stat"><b>${ts.length}</b><span>topics</span></div>
      </div>
    </div>
    ${cwHTML}
    <div class="section-title"><h2>📚 Topics</h2><span class="count">${ts.length} · every commercial-syllabus topic covered</span></div>
    <div class="grid grid-topics">${topicCards}</div>`,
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

  return {
    title: t.name,
    crumbs: [{ label: "🏠 Home", href: "#/" }, { label: t.name }],
    html: `
    <div class="row wrap mb-4" style="gap:12px">
      <span class="icon" style="font-size:38px">${t.icon || "📚"}</span>
      <div class="grow">
        <h1 style="font-size:var(--fs-2xl)">${esc(t.name)}</h1>
        <p class="muted" style="max-width:80ch">${esc(t.blurb || "")}</p>
      </div>
      <div class="col" style="align-items:flex-end;gap:4px">
        ${ringSVG(st.pct, 44)}
        <span class="xs faint">${st.doneVideos}/${st.videos || 0} videos</span>
      </div>
    </div>
    ${t.cwhSection ? `<div class="banner mb-4">🎯 Covers commercial-syllabus section: <b>${esc(t.cwhSection)}</b></div>` : ""}
    <div class="section-title"><h2>Subtopic coverage</h2><span class="count">click a subtopic to highlight covering resources</span></div>
    <div class="cov">${subs.map((s) => {
      const n = coverCount(s);
      return `<div class="cov-item ${n ? "" : "none"}" ><span class="ck">${n ? "✔" : "✖"}</span><span class="grow">${esc(s)}</span>
        <button class="chip" data-cov="${esc(s)}" title="${n ? n + " resource(s) cover this" : "no direct coverage found"}">${n || "–"}</button></div>`;
    }).join("")}</div>
    ${downloaded.length ? `<div class="section-title"><h2>⬇ Downloaded — offline ready</h2><span class="count">${fmtBytes(st.bytes)}</span></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(340px,1fr))">${downloaded.map((r) => resourceCard(t, r)).join("")}</div>` : ""}
    ${online.length ? `<div class="section-title"><h2>🌐 Online — free, no login</h2><span class="count">${online.length} resources</span></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(340px,1fr))">${online.map((r) => resourceCard(t, r)).join("")}</div>` : ""}
    ${!downloaded.length && !online.length ? emptyState("🕳️", "No resources yet", "Add some in catalog/catalog.json") : ""}`,
    mount(el) {
      el.querySelectorAll(".chip[data-cov]").forEach((ch) =>
        ch.addEventListener("click", () => {
          const was = ch.classList.contains("active");
          el.querySelectorAll(".chip[data-cov]").forEach((x) => x.classList.remove("active"));
          el.querySelectorAll(".res-card").forEach((x) => { x.style.opacity = ""; x.style.outline = ""; });
          if (was) return;
          ch.classList.add("active");
          const sub = ch.dataset.cov;
          el.querySelectorAll(".res-card").forEach((x) => {
            if ((x.dataset.covers || "").split("|").includes(sub)) x.style.outline = "2px solid var(--accent)";
            else x.style.opacity = ".38";
          });
        })
      );
    },
  };
}

// ---------- BROWSE (a library folder) ----------
export function renderBrowse(prefix) {
  const all = filesUnder(prefix).sort(nat);
  if (!all.length) {
    return {
      title: "Folder", crumbs: [{ label: "🏠 Home", href: "#/" }, { label: "Browser" }],
      html: emptyState("🗂️", "Nothing here yet", "Files appear as downloads finish — then hit ⟳ Re-scan.", `<button class="btn btn-sm" onclick="location.reload()">⟳ Reload</button>`),
    };
  }
  const own = ownerResource(prefix + "/x") || ownerResource(prefix);
  const title = own ? own.res.title : prefix.split("/").pop();
  const groups = {};
  for (const f of all) (groups[f.kind] ||= []).push(f);
  const order = ["video", "pdf", "book", "notebook", "archive", "data", "code", "doc", "image", "other"];
  const bytes = all.reduce((s, f) => s + f.size, 0);

  const sections = order.filter((k) => groups[k]).map((k) => `
    <div class="fgroup">
      <h4>${kindIcon(k)} ${KIND_LABEL[k] || k} <span class="faint">(${groups[k].length})</span></h4>
      ${groups[k].map((f) => {
        const done = fileProgress(f.path)?.done;
        const href = f.kind === "video" ? watchHref(f) : docHref(f);
        const rel = f.path.startsWith(prefix + "/") ? f.path.slice(prefix.length + 1) : f.path;
        const cut = rel.lastIndexOf("/");
        const parent = cut > -1 ? rel.slice(0, cut) : "";
        return `<a class="filerow" href="${href}">
          <span class="fk">${kindIcon(f.kind)}</span>
          <span class="fname grow truncate" title="${esc(f.path)}">${esc(dispName(f))}${parent ? ` <span class="faint xs mono">${esc(parent)}</span>` : ""}</span>
          ${done ? `<span class="done-dot" title="completed"></span>` : ""}
          <span class="fsize">${fmtBytes(f.size)}</span>
        </a>`;
      }).join("")}
    </div>`).join("");

  return {
    title,
    crumbs: [{ label: "🏠 Home", href: "#/" }, ...(own ? [{ label: own.topic.name, href: `#/topic/${enc(own.topic.id)}` }] : []), { label: title }],
    html: `
    <div class="row between wrap mb-4">
      <div><h1 style="font-size:var(--fs-2xl)">${esc(title)}</h1>
        <div class="muted small mono">${esc(prefix)}</div></div>
      <div class="row wrap">
        <span class="badge">${all.length} files</span><span class="badge">${fmtBytes(bytes)}</span>
        ${own?.res?.embed ? `<a class="btn btn-sm" href="#/online/${enc(own.res.id)}">▶ 1080p stream</a>` : ""}
      </div>
    </div>
    ${prefix.includes("/materials") ? `<div class="banner mb-4">🗜️ Course ZIP contents — run <b>scripts/extract.sh</b> once downloads finish to unpack notes/PDFs into browsable folders.</div>` : ""}
    ${sections}`,
  };
}

// ---------- WATCH (delegates to player.js) ----------
export function renderWatch(path) {
  const f = fileByPath(path);
  if (!f) {
    return {
      title: "Not found", crumbs: [{ label: "🏠 Home", href: "#/" }, { label: "Missing file" }],
      html: emptyState("🎬", "File not in library yet", "Downloads may still be running — re-scan and try again.", `<button class="btn btn-sm" onclick="location.reload()">⟳ Reload</button>`),
    };
  }
  const own = ownerResource(path);
  return {
    title: dispName(f),
    crumbs: [
      { label: "🏠 Home", href: "#/" },
      ...(own ? [{ label: own.topic.name, href: `#/topic/${enc(own.topic.id)}` }] : []),
      { label: dispName(f) },
    ],
    html: "",
    mount: (el) => mountWatch(el, f, own),
  };
}

// ---------- DOC viewer ----------
export function renderDoc(path) {
  const f = fileByPath(path);
  if (!f) {
    return { title: "Not found", crumbs: [{ label: "🏠 Home", href: "#/" }], html: emptyState("📄", "File not found", "It may still be downloading.") };
  }
  const own = ownerResource(path);
  const crumbs = [{ label: "🏠 Home", href: "#/" }, ...(own ? [{ label: own.topic.name, href: `#/topic/${enc(own.topic.id)}` }] : []), { label: dispName(f) }];
  const tools = `
    <div class="row wrap mb-3">
      <a class="btn btn-sm" href="${mediaUrl(f.path)}" download>⬇ Download (${fmtBytes(f.size)})</a>
      <a class="btn btn-sm btn-ghost" href="${mediaUrl(f.path)}" target="_blank" rel="noopener">↗ New tab</a>
      <button class="btn btn-sm" data-doc-done="${enc(f.path)}">✔ Toggle complete</button>
    </div>`;

  if (f.kind === "pdf") {
    return { title: dispName(f), crumbs, html: `${tools}<iframe class="docframe" src="${mediaUrl(f.path)}" title="${esc(f.name)}"></iframe>`, mount: mountDocDone };
  }
  if (["html", "htm"].includes(f.ext)) {
    return { title: dispName(f), crumbs, html: `${tools}<iframe class="docframe" sandbox="allow-scripts allow-modals" src="${mediaUrl(f.path)}" title="${esc(f.name)}"></iframe>`, mount: mountDocDone };
  }
  if (f.kind === "image") {
    return { title: dispName(f), crumbs, html: `${tools}<img src="${mediaUrl(f.path)}" alt="${esc(f.name)}" style="border-radius:var(--r-l);border:1px solid var(--border-soft)">`, mount: mountDocDone };
  }
  if (isTexty(f) && f.size < 3_000_000) {
    return {
      title: dispName(f), crumbs,
      html: `${tools}<pre class="codeview" id="docText">loading…</pre>`,
      mount(el) {
        mountDocDone(el);
        fetch(mediaUrl(f.path)).then((r) => r.text()).then((text) => {
          if (f.ext === "ipynb") {
            try {
              const nb = JSON.parse(text);
              text = (nb.cells || []).map((c) => `── ${String(c.cell_type).toUpperCase()} ${"─".repeat(24)}\n${Array.isArray(c.source) ? c.source.join("") : c.source || ""}`).join("\n\n") || text;
            } catch { /* show raw */ }
          }
          el.querySelector("#docText").textContent = text;
        }).catch(() => { el.querySelector("#docText").textContent = "(failed to load — use Download)"; });
      },
    };
  }
  // archives / books / anything else → download card
  const icon = kindIcon(f.kind);
  const hint = ["zip", "epub", "mobi", "rar", "7z"].includes(f.ext)
    ? `<div class="banner mt-3">🗜️ Archives can't preview in-browser. Download it, or run <b>scripts/extract.sh</b> (unpacks course ZIPs into browsable folders, then re-scan).</div>`
    : "";
  return {
    title: dispName(f), crumbs,
    html: `${tools}
      <div class="card center" style="padding:48px">
        <div style="font-size:44px">${icon}</div>
        <h3 class="mt-2">${esc(dispName(f))}</h3>
        <p class="muted small mono mt-1">${esc(f.path)}</p>
        <div class="mt-4"><a class="btn btn-primary" href="${mediaUrl(f.path)}" download>⬇ Download ${fmtBytes(f.size)}</a></div>
        ${hint}
      </div>`,
    mount: mountDocDone,
  };
}

function mountDocDone(el) {
  const btn = el.querySelector("[data-doc-done]");
  if (!btn) return;
  const path = decodeURIComponent(btn.dataset.docDone);
  const paint = () => {
    const done = fileProgress(path)?.done;
    btn.classList.toggle("btn-primary", !!done);
    btn.textContent = done ? "✔ Completed" : "✔ Toggle complete";
  };
  btn.addEventListener("click", () => {
    markFile(path, { done: !fileProgress(path)?.done });
    paint();
    toast(fileProgress(path)?.done ? "Marked complete" : "Marked incomplete");
    window.dispatchEvent(new CustomEvent("ocw:progress"));
  });
  paint();
}

// ---------- ONLINE (embeds / link cards) ----------
export function renderOnline(rid) {
  const found = resourceById(rid);
  if (!found) return render404("Resource not found");
  const { topic: t, res: r } = found;
  const crumbs = [{ label: "🏠 Home", href: "#/" }, { label: t.name, href: `#/topic/${enc(t.id)}` }, { label: r.title }];

  if (!r.embed) {
    return {
      title: r.title, crumbs,
      html: `<div class="card center" style="padding:56px 24px">
        <div style="font-size:44px">🌐</div>
        <h2 class="mt-2">${esc(r.title)}</h2>
        <p class="muted mt-2" style="max-width:60ch;margin-inline:auto">${esc(r.notes || "")}</p>
        <div class="mt-4 row" style="justify-content:center">
          <a class="btn btn-primary" href="${esc(r.providerUrl)}" target="_blank" rel="noopener">↗ Open ${esc(r.provider)}</a>
          <button class="btn" data-res-done="${enc(r.id)}">✔ Toggle complete</button>
        </div>
        <p class="xs faint mt-3">${r.noLogin ? "No login required · " : ""}${esc(r.license || "")}</p>
      </div>`,
      mount: mountResDone,
    };
  }

  return {
    title: r.title, crumbs,
    html: `
    <div class="row between wrap mb-3">
      <div class="grow">
        <h1 style="font-size:var(--fs-xl)">${esc(r.title)}</h1>
        <div class="muted small">${esc(r.provider)} · ${esc(r.embed.provider || "")} ${r.embed.quality ? "· up to " + esc(r.embed.quality) : ""}</div>
      </div>
      <div class="row wrap">
        <button class="btn btn-sm" data-res-done="${enc(r.id)}">✔ Toggle complete</button>
        <a class="btn btn-sm btn-ghost" href="${ytUrl(r.embed)}" target="_blank" rel="noopener">↗ YouTube</a>
        <a class="btn btn-sm btn-ghost" href="#/topic/${enc(t.id)}">↩ ${esc(t.name)}</a>
      </div>
    </div>
    <div class="embed-wrap"><div class="frame169">
      <iframe src="${ytEmbed(r.embed)}" title="${esc(r.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
    </div></div>
    ${r.community ? `<div class="banner mt-3">⚠️ <b>Community content</b> — not the vendor/author's official channel. Kept for completeness; prefer official sources above.</div>` : ""}
    <p class="muted small mt-3">${esc(r.notes || "")}</p>
    <p class="xs faint mt-2">Streaming officially embedded by the provider — no login, no paywall. Progress tracking works for this page via the ✔ button.</p>`,
    mount: mountResDone,
  };
}

function mountResDone(el) {
  const btn = el.querySelector("[data-res-done]");
  if (!btn) return;
  const id = decodeURIComponent(btn.dataset.resDone);
  const paint = () => {
    const done = state.progress.resources[id]?.done;
    btn.classList.toggle("btn-primary", !!done);
    btn.textContent = done ? "✔ Completed" : "✔ Toggle complete";
  };
  btn.addEventListener("click", () => {
    markResource(id, { done: !state.progress.resources[id]?.done });
    paint();
    toast("Progress saved");
    window.dispatchEvent(new CustomEvent("ocw:progress"));
  });
  paint();
}

// ---------- SEARCH ----------
export function renderSearch(q) {
  const { resources, files } = searchAll(q);
  if (!q.trim()) return { title: "Search", crumbs: [{ label: "🔍 Search" }], html: emptyState("🔍", "Search the hub", "Type a topic, course, provider or file name.") };
  const resHTML = resources.map(({ topic: t, res: r }) => {
    const href = r.localPath ? (firstPlayable(r.localPath) ? watchHref(firstPlayable(r.localPath)) : browseHref(r.localPath)) : (r.embed ? `#/online/${enc(r.id)}` : esc(r.providerUrl || "#/"));
    const ext = r.localPath ? "" : ` target="_blank" rel="noopener"`;
    return `<a class="srow" href="${href}"${ext}>
      <span class="sk">${r.embed || r.media === "video" ? "🎬" : r.localPath ? "⬇" : "🌐"}</span>
      <span class="grow"><b>${esc(r.title)}</b><br><span class="smeta">${esc(t.name)} · ${esc(r.provider)} · ${(r.covers || []).slice(0, 3).map(esc).join(", ")}</span></span>
    </a>`;
  }).join("");
  const fileHTML = files.map((f) => `<a class="srow" href="${f.kind === "video" ? watchHref(f) : docHref(f)}">
      <span class="sk">${kindIcon(f.kind)}</span>
      <span class="grow"><b class="truncate">${esc(dispName(f))}</b><br><span class="smeta mono truncate">${esc(f.path)}</span></span>
      <span class="fsize faint xs">${fmtBytes(f.size)}</span>
    </a>`).join("");

  return {
    title: `Search: ${q}`,
    crumbs: [{ label: "🏠 Home", href: "#/" }, { label: `🔍 "${q}"` }],
    html: `
    <h1 style="font-size:var(--fs-xl)">Results for “${esc(q)}”</h1>
    <div class="section-title"><h2>Resources</h2><span class="count">${resources.length}</span></div>
    <div class="col" style="gap:2px">${resHTML || `<p class="muted small">No resource matches.</p>`}</div>
    <div class="section-title"><h2>Library files</h2><span class="count">${files.length}${files.length >= 40 ? "+" : ""}</span></div>
    <div class="col" style="gap:2px">${fileHTML || `<p class="muted small">No file matches.</p>`}</div>`,
  };
}

// ---------- 404 ----------
export function render404(msg = "Page not found") {
  return {
    title: "Not found", crumbs: [{ label: "🏠 Home", href: "#/" }],
    html: emptyState("🧭", msg, "The library may still be downloading.", `<a class="btn btn-primary btn-sm" href="#/">← Back home</a>`),
  };
}