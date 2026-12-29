// Watch view: HTML5 player with playlist, resume, auto-advance, shortcuts,
// and an official-1080p-stream toggle (embedded YouTube from the provider).

import {
  videosUnder, fileProgress, markFile, ownerResource, fmtTime,
} from "./state.js";
import { mediaUrl, ytEmbed } from "./api.js";
import { toast, dispName, esc } from "./ui.js";

let current = null; // { video, path, save(), keyHandler, streaming }

const dirOf = (p) => p.slice(0, p.lastIndexOf("/"));

export function cleanupWatch() {
  if (!current) return;
  try { current.save?.(); } catch { /* page may be gone */ }
  if (current.keyHandler) document.removeEventListener("keydown", current.keyHandler);
  current = null;
}

export function mountWatch(el, file, own) {
  cleanupWatch();
  const playlist = videosUnder(dirOf(file.path));
  const idx = Math.max(0, playlist.findIndex((f) => f.path === file.path));
  const res = own?.res;
  const enc = encodeURIComponent;

  const plItems = playlist.map((f, i) => {
    const p = fileProgress(f.path);
    const st = p?.done ? "✓" : f.path === file.path ? "▶" : "";
    return `<div class="pl-item ${f.path === file.path ? "current" : ""}" data-i="${i}" data-path="${enc(f.path)}" role="button" tabindex="0">
      <span class="idx">${i + 1}</span><span class="nm truncate" title="${esc(dispName(f))}">${esc(dispName(f))}</span><span class="st">${st}</span>
    </div>`;
  }).join("");

  el.innerHTML = `
  <div class="player">
    <div class="player-main">
      <div class="video-shell" id="vshell">
        <video id="vplayer" controls preload="metadata" playsinline></video>
      </div>
      <div class="watch-info">
        <h2 id="wtitle">${esc(dispName(file))}</h2>
        <div class="muted small mt-1" id="wsub">
          ${res ? `<a href="#/topic/${enc(own.topic.id)}">${esc(res.title)}</a> · ${esc(res.provider)}` : esc(file.path)}
        </div>
        ${res?.embed ? `<div class="xs faint mt-1">📺 Offline copy is 360p — use "Watch in 1080p" for the official HD stream.</div>` : ""}
        <div class="watch-tools">
          <button class="btn btn-sm" id="doneBtn">✔ Mark complete</button>
          ${res?.embed ? `<button class="btn btn-primary btn-sm" id="streamBtn">▶ Watch in 1080p</button>` : ""}
          <a class="btn btn-sm btn-ghost" href="#/browse/${enc(dirOf(file.path))}">🗂 All files</a>
        </div>
        <div class="kbd-hints">
          <span><kbd>space</kbd> play/pause</span><span><kbd>←</kbd><kbd>→</kbd> ±5s</span>
          <span><kbd>J</kbd><kbd>L</kbd> ±10s</span><span><kbd>F</kbd> fullscreen</span>
          <span><kbd>N</kbd>/<kbd>P</kbd> next/prev</span><span><kbd>M</kbd> mark done</span>
        </div>
      </div>
    </div>
    <aside class="playlist">
      <div class="pl-head">Playlist · ${playlist.length} videos ${res?.embed ? "· <a href='#/online/" + enc(res.id) + "'>1080p stream ↗</a>" : ""}</div>
      <div class="pl-list" id="plList">${plItems || `<div class="pl-item">No playlist</div>`}</div>
    </aside>
  </div>`;

  const video = el.querySelector("#vplayer");
  const shell = el.querySelector("#vshell");
  const doneBtn = el.querySelector("#doneBtn");
  const streamBtn = el.querySelector("#streamBtn");
  let streaming = false;
  let lastSave = 0;
  let doneToasted = !!fileProgress(file.path)?.done;

  video.src = mediaUrl(file.path);

  const save = () => {
    if (streaming || !video.duration) return;
    markFile(file.path, { t: video.currentTime, dur: video.duration });
    lastSave = Date.now();
  };

  const paintDone = () => {
    const done = !!fileProgress(file.path)?.done;
    doneBtn.classList.toggle("btn-primary", done);
    doneBtn.textContent = done ? "✔ Completed" : "✔ Mark complete";
  };
  paintDone();

  const markDone = (silent) => {
    const done = !fileProgress(file.path)?.done;
    markFile(file.path, { done, t: video.currentTime || 0, dur: video.duration || null });
    paintDone();
    if (!silent) toast(done ? "Completed ✓" : "Marked incomplete");
    window.dispatchEvent(new CustomEvent("ocw:progress"));
    if (done && !doneToasted) { doneToasted = true; }
    paintPlaylist();
  };

  function paintPlaylist() {
    el.querySelectorAll(".pl-item[data-path]").forEach((it) => {
      const p = decodeURIComponent(it.dataset.path);
      const f = playlist.find((x) => x.path === p);
      const prog = fileProgress(p);
      it.classList.toggle("current", p === file.path);
      const st = it.querySelector(".st");
      if (st) st.textContent = prog?.done ? "✓" : p === file.path ? "▶" : "";
    });
  }

  const goTo = (i) => {
    const f = playlist[(i + playlist.length) % playlist.length];
    if (f) location.hash = `#/watch/${enc(f.path)}`;
  };

  // video events
  video.addEventListener("loadedmetadata", () => {
    const p = fileProgress(file.path);
    if (p?.t && p.t > 5 && p.t < video.duration - 10 && !p.done) {
      video.currentTime = p.t;
      toast(`Resumed at ${fmtTime(p.t)}`);
    }
    if (p?.done) { doneToasted = true; }
    paintDone();
  });
  video.addEventListener("timeupdate", () => {
    if (Date.now() - lastSave > 5000) save();
    if (!doneToasted && video.duration && video.currentTime / video.duration >= 0.92) {
      doneToasted = true;
      markFile(file.path, { done: true, t: video.currentTime, dur: video.duration });
      paintDone(); paintPlaylist();
      toast("Completed ✓ — nice work", "ok");
      window.dispatchEvent(new CustomEvent("ocw:progress"));
    }
  });
  video.addEventListener("pause", save);
  video.addEventListener("ended", () => {
    markFile(file.path, { done: true, t: 0, dur: video.duration });
    paintDone(); paintPlaylist();
    window.dispatchEvent(new CustomEvent("ocw:progress"));
    if (idx + 1 < playlist.length) {
      toast(`Next: ${dispName(playlist[idx + 1])}`);
      setTimeout(() => goTo(idx + 1), 900);
    } else {
      toast("🎉 Course playlist finished!");
    }
  });
  video.addEventListener("error", () => {
    const src = mediaUrl(file.path);
    shell.innerHTML = `<div class="empty" style="border:0"><div class="big">⚠️</div>
      <h3>Can't play this file yet</h3>
      <p class="muted small">It may still be downloading (partial file). Re-scan the library when downloads finish.</p>
      <div class="mt-3"><a class="btn btn-sm" href="${src}" download>⬇ Try download</a></div></div>`;
  });

  doneBtn.addEventListener("click", () => markDone(false));

  if (streamBtn && res?.embed) {
    streamBtn.addEventListener("click", () => {
      streaming = !streaming;
      if (streaming) {
        save();
        shell.innerHTML = `<div class="frame169"><iframe src="${ytEmbed(res.embed)}" title="${esc(res.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
        streamBtn.textContent = "⬇ Back to offline copy";
        toast("Official 1080p stream — position syncing pauses while streaming");
      } else {
        shell.innerHTML = `<video id="vplayer" controls preload="metadata" playsinline></video>`;
        const nv = shell.querySelector("video");
        nv.src = mediaUrl(file.path);
        nv.addEventListener("loadedmetadata", () => { if (fileProgress(file.path)?.t) nv.currentTime = fileProgress(file.path).t; });
        nv.addEventListener("timeupdate", () => { if (Date.now() - lastSave > 5000) { markFile(file.path, { t: nv.currentTime, dur: nv.duration }); lastSave = Date.now(); } });
        nv.addEventListener("ended", () => { if (idx + 1 < playlist.length) goTo(idx + 1); });
        current.video = nv;
        streamBtn.textContent = "▶ Watch in 1080p";
      }
    });
  }

  el.querySelectorAll(".pl-item[data-path]").forEach((it) => {
    const go = () => { location.hash = `#/watch/${it.dataset.path}`; };
    it.addEventListener("click", go);
    it.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
  });

  const keyHandler = (e) => {
    if (!el.isConnected) return;
    if (/input|textarea/i.test(document.activeElement?.tagName || "")) return;
    const v = current?.video || video;
    switch (e.key) {
      case " ": case "k": e.preventDefault(); v.paused ? v.play() : v.pause(); break;
      case "ArrowLeft": v.currentTime -= 5; break;
      case "ArrowRight": v.currentTime += 5; break;
      case "j": v.currentTime -= 10; break;
      case "l": v.currentTime += 10; break;
      case "f": shell.requestFullscreen?.(); break;
      case "n": goTo(idx + 1); break;
      case "p": goTo(idx - 1); break;
      case "m": markDone(false); break;
      default: return;
    }
  };
  document.addEventListener("keydown", keyHandler);

  current = { video, path: file.path, save, keyHandler, streaming: false };
  window.addEventListener("beforeunload", save, { once: true });
}