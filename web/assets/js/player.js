// Watch page (v2): theater player + Up Next cards rail, per-lecture ✔, notes drawer.

import { state, videosUnder, fileProgress, markFile, fmtTime, captionPathsFor, hlsFor } from "./state.js";
import { mediaUrl, ytEmbed, hlsUrl } from "./api.js";
import { toast, dispName, esc, thumbImg } from "./ui.js";
import { toggleNotes } from "./notes.js";

let current = null;
let activeHls = null; // hls.js instance, destroyed on cleanup
const dirOf = (p) => p.slice(0, p.lastIndexOf("/"));
const stemOf = (p) => p.split("/").pop().replace(/\.[a-z0-9]+$/i, "");
const thumbGrad = (seed, i = 0) => { let h = (i * 67) % 360; for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) % 360; h = (h + i * 47) % 360; return `background:linear-gradient(135deg,hsl(${h} 60% 26%),hsl(${(h + 60) % 360} 65% 14%))`; };

// Remappable letter shortcuts (ocw.keys.v1; defaults shown in the ? overlay).
// Space/arrows/J/L stay fixed by media-player convention.
export const DEFAULT_KEYS = { fullscreen: "f", next: "n", prev: "p", done: "m", notes: "x" };
export function getKeys() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("ocw.keys.v1") || "{}"); } catch { /* fresh */ }
  return { ...DEFAULT_KEYS, ...saved };
}

export function cleanupWatch() {
  try { activeHls?.destroy(); } catch { /* gone */ }
  activeHls = null;
  if (!current) return;
  try { current.save?.(); } catch { /* gone */ }
  if (current.keyHandler) document.removeEventListener("keydown", current.keyHandler);
  current = null;
}

// HLS sources (Phase ⑤): data/hls.json maps some videos to HLS dirs built by
// scripts/make-hls.py. Native HLS (Safari) → vendored hls.js (MSE) → mp4.
let hlsJsPromise = null;
function loadHlsJs() {
  if (window.Hls) return Promise.resolve(window.Hls);
  hlsJsPromise ??= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "/assets/vendor/hls.min.js";
    s.onload = () => res(window.Hls);
    s.onerror = rej;
    document.head.appendChild(s);
  });
  return hlsJsPromise;
}
async function attachHls(video, relDir, mp4Path) {
  const src = hlsUrl(relDir);
  const fallback = () => { video.src = mediaUrl(mp4Path); };
  try {
    if (video.canPlayType("application/vnd.apple.mpegurl")) { video.src = src; return; }
    const Hls = await loadHlsJs();
    if (!Hls?.isSupported()) throw new Error("HLS unsupported");
    const h = new Hls();
    activeHls = h;
    h.on(Hls.Events.ERROR, (_e, data) => {
      if (data?.fatal) { try { h.destroy(); } catch { /* gone */ } activeHls = null; fallback(); }
    });
    h.loadSource(src);
    h.attachMedia(video);
  } catch {
    fallback();
  }
}
// Captions come from data/captions.json (built by scan.py from the OCW leaf
// pages, which name the exact mp4 + caption file per lecture — 193/234
// videos). Fallback for courses without leaf pages (6.100L, 6.0002):
// normalized-stem match over the whole manifest (catches e.g.
// "6100l-lecture-2-…_captions.vtt" next to its video in another folder).
const normStem = (p) => {
  const s = stemOf(p).toLowerCase()
    .replace(/(_\d{3,4}p(_\d+_\d+)?|_300k|_captions|_subtitles|_en)$/i, "");
  return s.replace(/[_-]+/g, "");
};
function captionCandidates(path) {
  const mapped = captionPathsFor(path);
  if (mapped?.length) return mapped;
  const vs = normStem(path);
  if (vs.length < 4) return [];
  const vttFirst = (a, b) => (a.endsWith(".vtt") ? 0 : 1) - (b.endsWith(".vtt") ? 0 : 1);
  return state.manifest.files
    .filter((f) => {
      if (f.ext !== "vtt" && f.ext !== "srt") return false;
      const ns = normStem(f.path);
      return ns === vs || ns.startsWith(vs) || vs.startsWith(ns);
    })
    .map((f) => f.path)
    .sort(vttFirst);
}
// Browsers only render WebVTT <track>s; .srt sidecars (208 files, all of
// MIT 15.071's second caption copy) are converted client-side to a blob URL.
// Works identically in local (serve.py) and cloud (S3) modes.
const srtToVtt = (srt) =>
  "WEBVTT\n\n" + String(srt).replace(/\r\n?/g, "\n").replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
async function addTracks(video, path) {
  const cands = captionCandidates(path);
  for (let i = 0; i < cands.length; i++) {
    const p = cands[i];
    let src = mediaUrl(p);
    if (p.endsWith(".srt")) {
      try {
        const text = await (await fetch(mediaUrl(p))).text();
        src = URL.createObjectURL(new Blob([srtToVtt(text)], { type: "text/vtt" }));
      } catch { continue; }
    }
    const t = document.createElement("track");
    t.kind = "captions";
    t.label = i === 0 ? "Captions (English)" : `Captions ${i + 1}`;
    t.srclang = "en";
    t.src = src;
    if (i === 0) t.default = true;
    video.appendChild(t);
  }
  try { if (video.textTracks?.[0]) video.textTracks[0].mode = "showing"; } catch { /* menu only */ }
}

export function mountWatch(el, file, own) {
  cleanupWatch();
  const playlist = videosUnder(dirOf(file.path));
  const idx = Math.max(0, playlist.findIndex((f) => f.path === file.path));
  const res = own?.res, enc = encodeURIComponent;

  const upItems = playlist.map((f, i) => {
    const p = fileProgress(f.path);
    return `<div class="upcard ${p?.done ? "done" : ""} ${f.path === file.path ? "current" : ""}" data-i="${i}" data-path="${enc(f.path)}" role="button" tabindex="0">
      <button class="check" data-check="${enc(f.path)}" title="Toggle complete">✓</button>
      <div class="uthumb" style="${thumbGrad(f.path, i)}">${thumbImg(f)}<span class="pglyph">▶</span>${(p?.dur || f.dur) ? `<span class="dur">${fmtTime(p?.dur || f.dur)}</span>` : ""}${p?.t && p?.dur ? `<span class="prog"><i style="width:${Math.min(100, (p.t / p.dur) * 100)}%"></i></span>` : ""}</div>
      <div class="ut grow"><div class="utt" title="${esc(dispName(f))}">${esc(dispName(f))}</div>
      <div class="um">${playlist.length > 1 ? `${i + 1} of ${playlist.length}` : ""}${p?.done ? " · ✓ done" : p?.t > 5 ? ` · ${fmtTime(p.t)} watched` : ""}</div></div>
    </div>`;
  }).join("");

  el.innerHTML = `
  <div class="watch-grid">
    <div>
      <div class="player-shell" id="vshell">
        <video id="vplayer" controls preload="metadata" playsinline crossorigin="anonymous"></video>
      </div>
      <h1 class="watch-title">${esc(dispName(file))}</h1>
      <div class="watch-sub">${res ? `<a href="#/topic/${enc(own.topic.id)}">${esc(res.title)}</a> · ${esc(res.provider)}` : esc(file.path)}
        ${playlist.length > 1 ? ` · Lesson ${idx + 1} of ${playlist.length}` : ""}</div>
      ${res?.embed ? `<div class="xs faint mt1">📺 Offline copy is 360p — “Watch in 1080p” uses the official stream.</div>` : ""}
      <div class="watch-tools">
        <button class="btn btn-sm" id="doneBtn">✔ Mark complete</button>
        <button class="btn btn-sm btn-ghost" id="notesBtn">📝 Notes</button>
        ${res?.embed ? `<button class="btn btn-primary btn-sm" id="streamBtn">▶ Watch in 1080p</button>` : ""}
        ${idx > 0 ? `<a class="btn btn-sm btn-ghost" href="#/watch/${enc(playlist[idx - 1].path)}">⏮ Prev</a>` : ""}
        ${idx + 1 < playlist.length ? `<a class="btn btn-sm btn-ghost" href="#/watch/${enc(playlist[idx + 1].path)}">Next ⏭</a>` : ""}
        <a class="btn btn-sm btn-ghost" href="#/browse/${enc(dirOf(file.path))}">🗂 All files</a>
      </div>
      <div class="kbd-hints">
        <span><kbd>space</kbd> play</span><span><kbd>←</kbd><kbd>→</kbd> ±5s</span><span><kbd>J</kbd><kbd>L</kbd> ±10s</span>
        <span><kbd>${esc(getKeys().fullscreen.toUpperCase())}</kbd> fullscreen</span><span><kbd>${esc(getKeys().next.toUpperCase())}</kbd>/<kbd>${esc(getKeys().prev.toUpperCase())}</kbd> next/prev</span><span><kbd>${esc(getKeys().done.toUpperCase())}</kbd> done</span><span><kbd>${esc(getKeys().notes.toUpperCase())}</kbd> notes</span><span><kbd>?</kbd> all shortcuts</span>
      </div>
    </div>
    <aside class="upnext" aria-label="Up next">
      <div class="un-head"><h3>Up next</h3><div class="faint xs mt1">${playlist.length} videos${res?.embed ? ` · <a href="#/online/${enc(res.id)}" style="color:var(--accent)">1080p stream ↗</a>` : ""}</div></div>
      <div class="un-tools" id="unTools">
        <button class="chip active" data-f="all">All</button>
        <button class="chip" data-f="upnext">Up next</button>
        <button class="chip" data-f="done">✓ Done</button>
      </div>
      <div class="un-list" id="unList">${upItems || `<div class="upcard">No playlist</div>`}</div>
    </aside>
  </div>`;

  const video = el.querySelector("#vplayer"), shell = el.querySelector("#vshell");
  const doneBtn = el.querySelector("#doneBtn"), streamBtn = el.querySelector("#streamBtn");
  let streaming = false, lastSave = 0, doneToasted = !!fileProgress(file.path)?.done;
  const hlsRel = hlsFor(file.path);
  if (hlsRel) attachHls(video, hlsRel, file.path); // async; falls back to mp4
  else video.src = mediaUrl(file.path);
  addTracks(video, file.path); // async: SRT conversion / track wiring

  const save = () => { if (streaming || !video.duration) return; markFile(file.path, { t: video.currentTime, dur: video.duration }); lastSave = Date.now(); };
  const paintDone = () => { const d = !!fileProgress(file.path)?.done; doneBtn.classList.toggle("btn-primary", d); doneBtn.textContent = d ? "✔ Completed" : "✔ Mark complete"; };
  paintDone();
  function paintList() {
    el.querySelectorAll(".upcard[data-path]").forEach((it) => {
      const p = decodeURIComponent(it.dataset.path), prog = fileProgress(p);
      it.classList.toggle("current", p === file.path);
      it.classList.toggle("done", !!prog?.done);
    });
  }
  const markDone = () => {
    const done = !fileProgress(file.path)?.done;
    markFile(file.path, { done, t: video.currentTime || 0, dur: video.duration || null });
    paintDone(); paintList(); toast(done ? "Completed ✓" : "Marked incomplete");
    window.dispatchEvent(new CustomEvent("ocw:progress")); if (done) doneToasted = true;
  };
  const goTo = (i) => { const f = playlist[(i + playlist.length) % playlist.length]; if (f) location.hash = `#/watch/${enc(f.path)}`; };

  video.addEventListener("loadedmetadata", () => {
    const p = fileProgress(file.path);
    if (p?.t && p.t > 5 && p.t < video.duration - 10 && !p.done) { video.currentTime = p.t; toast(`Resumed at ${fmtTime(p.t)} of ${fmtTime(video.duration)}`); }
    if (p?.done) doneToasted = true; paintDone();
  });
  video.addEventListener("timeupdate", () => {
    if (Date.now() - lastSave > 5000) save();
    if (!doneToasted && video.duration && video.currentTime / video.duration >= 0.92) {
      doneToasted = true; markFile(file.path, { done: true, t: video.currentTime, dur: video.duration });
      paintDone(); paintList(); toast("Completed ✓ — nice work"); window.dispatchEvent(new CustomEvent("ocw:progress"));
    }
  });
  video.addEventListener("pause", save);
  video.addEventListener("ended", () => {
    markFile(file.path, { done: true, t: 0, dur: video.duration }); paintDone(); paintList();
    window.dispatchEvent(new CustomEvent("ocw:progress"));
    if (idx + 1 < playlist.length) { toast(`Next: ${dispName(playlist[idx + 1])}`); setTimeout(() => goTo(idx + 1), 900); }
    else toast("🎉 Playlist finished!");
  });
  video.addEventListener("error", () => {
    shell.innerHTML = `<div class="empty" style="border:0"><div class="big">⚠️</div><h3>Can't play this file yet</h3>
      <p class="muted small mt1">It may still be downloading. Re-scan when downloads finish.</p>
      <div class="mt3"><a class="btn btn-sm" href="${mediaUrl(file.path)}" download>⬇ Try download</a></div></div>`;
  });

  doneBtn.addEventListener("click", markDone);
  el.querySelector("#notesBtn").addEventListener("click", () => toggleNotes(file.path, { getTime: () => (streaming ? null : video.currentTime) }));

  el.querySelectorAll(".upcard[data-path]").forEach((it) => {
    const go = () => { location.hash = `#/watch/${it.dataset.path}`; };
    it.addEventListener("click", (e) => { if (!e.target.closest("[data-check]")) go(); });
    it.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
  });
  el.querySelectorAll("[data-check]").forEach((ck) => ck.addEventListener("click", (e) => {
    e.stopPropagation();
    const p = decodeURIComponent(ck.dataset.check), was = !!fileProgress(p)?.done;
    markFile(p, { done: !was, t: fileProgress(p)?.t || 0, dur: fileProgress(p)?.dur || null });
    paintList(); window.dispatchEvent(new CustomEvent("ocw:progress")); toast(was ? "Marked incomplete" : "Completed ✓");
  }));
  el.querySelectorAll("#unTools .chip").forEach((ch) => ch.addEventListener("click", () => {
    el.querySelectorAll("#unTools .chip").forEach((x) => x.classList.remove("active")); ch.classList.add("active");
    const f = ch.dataset.f;
    el.querySelectorAll(".upcard[data-path]").forEach((it) => {
      const p = decodeURIComponent(it.dataset.path), i = playlist.findIndex((x) => x.path === p), done = !!fileProgress(p)?.done;
      const ok = f === "all" || (f === "done" ? done : (!done && i >= idx));
      it.classList.toggle("hidden", !ok);
    });
  }));

  if (streamBtn && res?.embed) streamBtn.addEventListener("click", () => {
    streaming = !streaming;
    if (streaming) {
      save();
      shell.innerHTML = `<div class="frame169"><iframe src="${ytEmbed(res.embed)}" title="${esc(res.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
      streamBtn.textContent = "⬇ Back to offline copy"; toast("Official 1080p stream — position syncing pauses");
    } else {
      shell.innerHTML = `<video id="vplayer" controls preload="metadata" playsinline></video>`;
      const nv = shell.querySelector("video"); nv.src = mediaUrl(file.path);
      nv.addEventListener("loadedmetadata", () => { if (fileProgress(file.path)?.t) nv.currentTime = fileProgress(file.path).t; });
      nv.addEventListener("timeupdate", () => { if (Date.now() - lastSave > 5000) { markFile(file.path, { t: nv.currentTime, dur: nv.duration }); lastSave = Date.now(); } });
      nv.addEventListener("ended", () => { if (idx + 1 < playlist.length) goTo(idx + 1); });
      addTracks(nv, file.path);
      current.video = nv; streamBtn.textContent = "▶ Watch in 1080p";
    }
  });

  const keyHandler = (e) => {
    if (!el.isConnected) return;
    if (/input|textarea/i.test(document.activeElement?.tagName || "")) return;
    const v = current?.video || video;
    const keys = getKeys();
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === keys.fullscreen) { shell.requestFullscreen?.(); return; }
    if (k === keys.next) { goTo(idx + 1); return; }
    if (k === keys.prev) { goTo(idx - 1); return; }
    if (k === keys.done) { markDone(); return; }
    if (k === keys.notes) { toggleNotes(file.path, { getTime: () => video.currentTime }); return; }
    switch (e.key) {
      case " ": case "k": e.preventDefault(); v.paused ? v.play() : v.pause(); break;
      case "ArrowLeft": v.currentTime -= 5; break;
      case "ArrowRight": v.currentTime += 5; break;
      case "j": v.currentTime -= 10; break;
      case "l": v.currentTime += 10; break;
      default: return;
    }
  };
  document.addEventListener("keydown", keyHandler);
  current = { video, path: file.path, save, keyHandler };
  window.addEventListener("beforeunload", save, { once: true });
}
