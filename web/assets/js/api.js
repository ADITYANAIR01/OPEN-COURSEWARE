// API helpers — thin fetch layer over the hub server.

export async function getJSON(url, opts) {
  const r = await fetch(url, opts);
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`);
  return r.json();
}

export const api = {
  health: () => getJSON("/api/health"),
  catalog: () => getJSON("/api/catalog"),
  manifest: (fresh = false) => getJSON("/api/manifest" + (fresh ? "?fresh=1" : "")),
  rescan: () => getJSON("/api/rescan", { method: "POST" }),
};

/** URL for a library file (manifest "path" is relative to library/). */
export const mediaUrl = (p) => "/media/" + String(p).split("/").map(encodeURIComponent).join("/");

/** Embeddable YouTube iframe URL (official provider embeds — no login). */
export const ytEmbed = (e) =>
  e.kind === "video"
    ? `https://www.youtube.com/embed/${e.id}?rel=0`
    : `https://www.youtube.com/embed/videoseries?list=${e.id}&rel=0`;

/** Canonical YouTube URL (for "open on YouTube" links). */
export const ytUrl = (e) =>
  e.kind === "video" ? `https://youtu.be/${e.id}` : `https://www.youtube.com/playlist?list=${e.id}`;