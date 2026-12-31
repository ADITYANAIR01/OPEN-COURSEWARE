// Unit tests for the pure progress merge (docs/AWS-RE-EVALUATION.md §3.3).
// Run: npm test  (tsx + node:test — no AWS, no network)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mergeEntry,
  mergeStores,
  sanitizeStore,
  diffSince,
  stripTombstones,
  MAX_ENTRY_BYTES,
  type FileEntry,
  type ProgressStore,
} from "../lib/progress-merge";

const NOW = 1_700_000_000_000;

test("LWW: later client ts wins outside the tie window", () => {
  const a = { t: 10, ts: NOW };
  const b = { t: 99, ts: NOW + 60_000 };
  assert.equal(mergeEntry(a, b), b);
  assert.equal(mergeEntry(b, a), b);
});

test("tie window: srvTs (server receive-time) decides within ±5s", () => {
  const olderButReceivedLater = { t: 50, ts: NOW, srvTs: NOW + 9_000 };
  const newerButReceivedEarlier = { t: 60, ts: NOW + 2_000, srvTs: NOW + 1_000 };
  assert.equal(mergeEntry(newerButReceivedEarlier, olderButReceivedLater), olderButReceivedLater);
  assert.equal(mergeEntry(olderButReceivedLater, newerButReceivedEarlier), olderButReceivedLater);
});

test("exact tie: deterministic canonical-JSON winner, order-independent", () => {
  const a = { t: 10, ts: NOW };
  const b = { t: 20, ts: NOW };
  assert.equal(mergeEntry(a, b), mergeEntry(b, a));
  assert.equal(mergeEntry(a, b)?.t, 20); // '{"t":20,...}' > '{"t":10,...}'
});

test("mergeStores is commutative + idempotent (convergence)", () => {
  const a: ProgressStore = {
    files: { "x.mp4": { t: 5, ts: NOW }, "y.mp4": { t: 1, ts: NOW - 100_000 } },
    resources: { r1: { done: true, ts: NOW } },
  };
  const b: ProgressStore = {
    files: { "x.mp4": { t: 9, ts: NOW + 100_000 }, "z.mp4": { t: 3, ts: NOW } },
    resources: { r1: { ts: NOW - 500_000 } },
  };
  const ab = mergeStores(a, b);
  const ba = mergeStores(b, a);
  assert.deepEqual(ab, ba);
  assert.deepEqual(mergeStores(ab, ab), ab);
  assert.equal(ab.files["x.mp4"].t, 9);
  assert.equal(ab.resources["r1"].done, true);
});

test("tombstones propagate: newer delete wins, older delete loses", () => {
  const alive: FileEntry = { t: 30, ts: NOW };
  const dead: FileEntry = { ts: NOW + 10_000, deleted: true };
  assert.deepEqual(mergeEntry(alive, dead), dead);
  const revive = { t: 5, ts: NOW + 20_000 };
  assert.deepEqual(mergeEntry(dead, revive), revive);
});

test("sanitizeStore drops malformed entries and clamps future ts", () => {
  const s = sanitizeStore(
    {
      files: {
        ok: { t: 12, dur: 100, done: true, ts: NOW },
        badTs: { t: 1, ts: "soon" },
        noTs: { t: 1 },
        negTs: { t: 1, ts: -5 },
        future: { t: 1, ts: NOW + 10 * 60_000 },
        junk: "nope",
        negT: { t: -3, ts: NOW },
      },
      resources: { r: { done: true, ts: NOW }, bad: { done: "yes", ts: NOW } },
      extra: { ts: NOW },
    },
    NOW
  );
  assert.deepEqual(Object.keys(s.files).sort(), ["future", "negT", "ok"]);
  assert.equal(s.files.ok.done, true);
  assert.ok(s.files.future.ts <= NOW + 5 * 60_000, "future ts clamped into skew window");
  assert.equal(s.files.negT.t, undefined, "negative t dropped, entry kept");
  assert.equal(s.resources.r.done, true);
  assert.equal(s.resources.bad.done, undefined, "non-boolean done coerced off");
});

test("sanitizeStore strips unknown fields (10 KB entry cap is defense-in-depth)", () => {
  // Field whitelisting means a payload-huge unknown field never reaches the
  // cap check; the cleaned entry is tiny and kept. The cap still guards any
  // future known-field additions.
  const big = { t: 1, ts: NOW, note: "x".repeat(MAX_ENTRY_BYTES) };
  const s = sanitizeStore({ files: { big }, resources: {} }, NOW);
  assert.deepEqual(s.files.big, { ts: NOW, t: 1 });
});

test("sanitizeStore tolerates garbage top-level input", () => {
  assert.deepEqual(sanitizeStore(null, NOW), { files: {}, resources: {} });
  assert.deepEqual(sanitizeStore([1, 2], NOW), { files: {}, resources: {} });
  assert.deepEqual(sanitizeStore("x", NOW), { files: {}, resources: {} });
});

test("diffSince returns only newer entries (delta sync)", () => {
  const s: ProgressStore = {
    files: { a: { ts: 100 }, b: { ts: 300 } },
    resources: { r: { ts: 200 } },
  };
  const d = diffSince(s, 200);
  assert.deepEqual(Object.keys(d.files), ["b"]);
  assert.deepEqual(Object.keys(d.resources), []);
});

test("stripTombstones GCs old tombstones, keeps live entries + fresh tombstones", () => {
  const s: ProgressStore = {
    files: {
      oldDead: { ts: NOW - 200 * 24 * 3600 * 1000, deleted: true },
      freshDead: { ts: NOW - 1000, deleted: true },
      alive: { ts: NOW - 200 * 24 * 3600 * 1000, t: 5 },
    },
    resources: {},
  };
  const out = stripTombstones(s, NOW);
  assert.deepEqual(Object.keys(out.files).sort(), ["alive", "freshDead"]);
});
