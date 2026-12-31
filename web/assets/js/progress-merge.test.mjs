// Parity tests for the browser mirror — same spec cases as
// cdk/test/progress-merge.test.ts. Run: node --test web/assets/js/progress-merge.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mergeEntry,
  mergeStores,
  sanitizeStore,
  diffSince,
  stripTombstones,
  MAX_ENTRY_BYTES,
} from "./progress-merge.mjs";

const NOW = 1_700_000_000_000;

test("LWW: later client ts wins outside the tie window", () => {
  const a = { t: 10, ts: NOW };
  const b = { t: 99, ts: NOW + 60_000 };
  assert.equal(mergeEntry(a, b), b);
  assert.equal(mergeEntry(b, a), b);
});

test("tie window: srvTs decides within ±5s", () => {
  const olderButReceivedLater = { t: 50, ts: NOW, srvTs: NOW + 9_000 };
  const newerButReceivedEarlier = { t: 60, ts: NOW + 2_000, srvTs: NOW + 1_000 };
  assert.equal(mergeEntry(newerButReceivedEarlier, olderButReceivedLater), olderButReceivedLater);
  assert.equal(mergeEntry(olderButReceivedLater, newerButReceivedEarlier), olderButReceivedLater);
});

test("exact tie: deterministic canonical-JSON winner, order-independent", () => {
  const a = { t: 10, ts: NOW };
  const b = { t: 20, ts: NOW };
  assert.equal(mergeEntry(a, b), mergeEntry(b, a));
  assert.equal(mergeEntry(a, b)?.t, 20);
});

test("mergeStores commutative + idempotent", () => {
  const a = {
    files: { "x.mp4": { t: 5, ts: NOW }, "y.mp4": { t: 1, ts: NOW - 100_000 } },
    resources: { r1: { done: true, ts: NOW } },
  };
  const b = {
    files: { "x.mp4": { t: 9, ts: NOW + 100_000 }, "z.mp4": { t: 3, ts: NOW } },
    resources: { r1: { ts: NOW - 500_000 } },
  };
  const ab = mergeStores(a, b);
  assert.deepEqual(ab, mergeStores(b, a));
  assert.deepEqual(mergeStores(ab, ab), ab);
  assert.equal(ab.files["x.mp4"].t, 9);
  assert.equal(ab.resources["r1"].done, true);
});

test("tombstones propagate both ways by ts", () => {
  const alive = { t: 30, ts: NOW };
  const dead = { ts: NOW + 10_000, deleted: true };
  assert.deepEqual(mergeEntry(alive, dead), dead);
  assert.deepEqual(mergeEntry(dead, { t: 5, ts: NOW + 20_000 }), { t: 5, ts: NOW + 20_000 });
});

test("sanitize drops malformed entries, clamps future ts, strips unknown fields", () => {
  const s = sanitizeStore(
    {
      files: {
        ok: { t: 12, dur: 100, done: true, ts: NOW },
        badTs: { t: 1, ts: "soon" },
        future: { t: 1, ts: NOW + 10 * 60_000 },
        big: { t: 1, ts: NOW, note: "x".repeat(MAX_ENTRY_BYTES) },
      },
      resources: { bad: { done: "yes", ts: NOW } },
    },
    NOW
  );
  // Field-whitelisting strips the oversized unknown `note` (the 10KB entry
  // cap then never binds for known fields — kept as defense in depth).
  assert.deepEqual(Object.keys(s.files).sort(), ["big", "future", "ok"]);
  assert.deepEqual(s.files.big, { ts: NOW, t: 1 });
  assert.ok(s.files.future.ts <= NOW + 5 * 60_000);
  assert.equal(s.resources.bad.done, undefined);
});

test("diffSince + stripTombstones", () => {
  const s = {
    files: {
      a: { ts: NOW - 100_000 },
      b: { ts: NOW },
      oldDead: { ts: NOW - 200 * 24 * 3600 * 1000, deleted: true },
    },
    resources: {},
  };
  assert.deepEqual(Object.keys(diffSince(s, NOW - 50_000).files), ["b"]);
  assert.deepEqual(Object.keys(stripTombstones(s, NOW).files).sort(), ["a", "b"]);
});
