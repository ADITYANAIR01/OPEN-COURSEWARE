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

// Dual-mode endpoints: /catalog.json + /manifest.json work BOTH locally (serve.py
// alias routes) and in the cloud build (S3+CloudFront artifacts of the same names —
// catalog/catalog.json and data/manifest.json ship to the web-dist bucket root at
// deploy time). /media/* and /thumb/* are already identical in both modes.
export const api = {
  health: () => getJSON("/api/health"),
  catalog: () => getJSON("/catalog.json"),
  manifest: (fresh = false) => getJSON("/manifest.json" + (fresh ? "?fresh=1" : "")),
  captions: () => getJSON("/captions.json"), // video path -> [subtitle paths]; committed artifact, dual-mode
  hls: () => getJSON("/hls.json"), // video path -> HLS dir (scripts/make-hls.py); dual-mode like captions
  rescan: () => getJSON("/api/rescan", { method: "POST" }), // local mode only
};

export const mediaUrl = (p) => "/media/" + String(p).split("/").map(encodeURIComponent).join("/");
// HLS playlist for a video dir (rel without extension): local serve.py hls-out/
// route and the cloud hls/* CloudFront behavior share this exact shape.
export const hlsUrl = (relDir) => "/hls/" + String(relDir).split("/").map(encodeURIComponent).join("/") + "/master.m3u8";
// .png suffix = cloud-build parity: S3 mirrors data/thumbs/ 1:1 under thumb/, so
// /thumb/<rel>.png hits the exact object key. serve.py strips the suffix locally.
export const thumbUrl = (p) => "/thumb/" + String(p).split("/").map(encodeURIComponent).join("/") + ".png";

export const ytEmbed = (e) =>
  e.kind === "video"
    ? `https://www.youtube.com/embed/${e.id}?rel=0`
    : `https://www.youtube.com/embed/videoseries?list=${e.id}&rel=0`;

export const ytUrl = (e) =>
  e.kind === "video" ? `https://youtu.be/${e.id}` : `https://www.youtube.com/playlist?list=${e.id}`;
