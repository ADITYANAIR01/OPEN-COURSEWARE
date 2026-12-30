// API helpers — fetch with timeout + retries so a slow first manifest scan
// (library scan on server start) doesn't surface as a failed load.

async function getJSON(url, opts = {}, tries = 3) {
  let lastErr;
  for (let attempt = 0; attempt < tries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const r = await fetch(url, { ...opts, signal: ctrl.signal });
      clearTimeout(timer);
      if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      clearTimeout(timer);
      lastErr = e;
      if (attempt < tries - 1) await new Promise((res) => setTimeout(res, 600 * (attempt + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export const api = {
  health: () => getJSON("/api/health"),
  catalog: () => getJSON("/api/catalog"),
  manifest: (fresh = false) => getJSON("/api/manifest" + (fresh ? "?fresh=1" : "")),
  rescan: () => getJSON("/api/rescan", { method: "POST" }),
};

export const mediaUrl = (p) => "/media/" + String(p).split("/").map(encodeURIComponent).join("/");
export const thumbUrl = (p) => "/thumb/" + String(p).split("/").map(encodeURIComponent).join("/");

export const ytEmbed = (e) =>
  e.kind === "video"
    ? `https://www.youtube.com/embed/${e.id}?rel=0`
    : `https://www.youtube.com/embed/videoseries?list=${e.id}&rel=0`;

export const ytUrl = (e) =>
  e.kind === "video" ? `https://youtu.be/${e.id}` : `https://www.youtube.com/playlist?list=${e.id}`;
