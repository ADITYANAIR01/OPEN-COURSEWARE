// TEMP v2 notes drawer — non-modal right drawer, per-file notes in localStorage.
import { getNote, setNote, allNotes, fileByPath } from "./state.js";
import { dispName } from "./ui.js";

let drawer = null, scrim = null, cur = null, getTime = null, saveTimer = null;
const escT = (s) => String(s ?? "").replace(/</g, "&lt;");

function build() {
  scrim = document.createElement("div");
  scrim.className = "drawer-scrim";
  scrim.addEventListener("click", closeNotes);
  drawer = document.createElement("aside");
  drawer.className = "drawer";
  drawer.id = "notesDrawer";
  drawer.setAttribute("aria-label", "Notes");
  drawer.innerHTML = `
    <div class="dhead"><h3>📝 Notes</h3><span class="xs faint" id="noteSaved"></span>
      <button class="btn btn-ghost btn-sm" id="noteClose" aria-label="Close notes">✕</button></div>
    <div class="dbody">
      <div class="xs faint mb2 truncate" id="noteFor"></div>
      <textarea id="noteArea" placeholder="Your notes for this file… (saved locally; included in Export)"></textarea>
      <div class="row mt2" style="gap:8px">
        <button class="btn btn-sm" id="noteTs">＋ timestamp</button>
        <span class="xs faint" id="noteHint"></span>
      </div>
      <div class="sec-title" style="margin:24px 0 10px"><h2 style="font-size:15px">Other notes</h2></div>
      <div id="noteList"></div>
    </div>`;
  document.body.appendChild(scrim);
  document.body.appendChild(drawer);
  drawer.querySelector("#noteClose").addEventListener("click", closeNotes);
  const area = drawer.querySelector("#noteArea");
  area.addEventListener("input", () => {
    clearTimeout(saveTimer);
    drawer.querySelector("#noteSaved").textContent = "";
    saveTimer = setTimeout(() => {
      setNote(cur, area.value);
      drawer.querySelector("#noteSaved").textContent = "saved ✓";
      renderList();
    }, 400);
  });
  drawer.querySelector("#noteTs").addEventListener("click", () => {
    if (!getTime) return;
    const t = getTime();
    if (t == null || !isFinite(t)) return;
    const stamp = `[${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}] `;
    const s = area.selectionStart ?? area.value.length;
    area.value = area.value.slice(0, s) + stamp + area.value.slice(s);
    area.dispatchEvent(new Event("input")); area.focus();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && drawer?.classList.contains("open")) closeNotes();
  });
}
function renderList() {
  const list = drawer.querySelector("#noteList");
  const entries = Object.entries(allNotes()).filter(([p]) => p !== cur)
    .sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0)).slice(0, 30);
  if (!entries.length) { list.innerHTML = `<p class="xs faint">No notes on other files yet.</p>`; return; }
  list.innerHTML = entries.map(([p, n]) => {
    const f = fileByPath(p);
    const href = f?.kind === "video" ? `#/watch/${encodeURIComponent(p)}` : `#/doc/${encodeURIComponent(p)}`;
    return `<div class="note-row">
      <a class="nt grow" href="${href}"><b class="xs" style="display:block">${escT(f ? dispName(f) : p)}</b>
      <span class="faint">${escT(String(n.text).slice(0, 90))}${n.text.length > 90 ? "…" : ""}</span></a>
      <span class="nx" data-del="${encodeURIComponent(p)}" title="Delete note">✕</span></div>`;
  }).join("");
  list.querySelectorAll("[data-del]").forEach((x) => x.addEventListener("click", () => { setNote(decodeURIComponent(x.dataset.del), ""); renderList(); }));
}
export function closeNotes() {
  if (!drawer) return;
  drawer.classList.remove("open"); scrim.classList.remove("open"); cur = null; getTime = null;
}
export function toggleNotes(path, opts = {}) {
  if (!drawer) build();
  if (drawer.classList.contains("open") && cur === path) return closeNotes();
  cur = path; getTime = opts.getTime || null;
  const f = fileByPath(path);
  drawer.querySelector("#noteFor").textContent = f ? dispName(f) : path;
  drawer.querySelector("#noteArea").value = getNote(path)?.text || "";
  drawer.querySelector("#noteSaved").textContent = "";
  drawer.querySelector("#noteHint").textContent = getTime ? "＋ inserts current video time" : "";
  drawer.querySelector("#noteTs").style.display = getTime ? "" : "none";
  renderList();
  drawer.classList.add("open"); scrim.classList.add("open");
  drawer.querySelector("#noteArea").focus();
}
