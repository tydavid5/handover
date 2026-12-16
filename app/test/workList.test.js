import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeWorkItems, cappedList, collectPages } from "../src/workList.js";

const item = (key, status) => ({ key, summary: key, status });

test("done is counted only from done statuses", () => {
  const s = summarizeWorkItems([
    item("A-1", "Done"),
    item("A-2", "closed"),
    item("A-3", "Resolved"),
    item("A-4", "In Progress"),
    item("A-5", "To Do"),
  ]);
  assert.equal(s.doneCount, 3);
  assert.equal(s.openCount, 2);
  assert.equal(s.unknownCount, 0);
});

test("null-status items are unknown, never counted as done", () => {
  const s = summarizeWorkItems([item("A-1", null), item("A-2", undefined), item("A-3", ""), item("A-4", "  "), item("A-5", "Done")]);
  assert.equal(s.unknownCount, 4);
  assert.equal(s.doneCount, 1);
  assert.equal(s.openCount, 0);
  assert.deepEqual(s.unknown.map((i) => i.key), ["A-1", "A-2", "A-3", "A-4"]);
});

test("all null-status and empty lists stay honest", () => {
  const all = summarizeWorkItems([item("A-1", null), item("A-2", null)]);
  assert.equal(all.doneCount, 0);
  assert.equal(all.unknownCount, 2);
  const empty = summarizeWorkItems([]);
  assert.deepEqual([empty.openCount, empty.doneCount, empty.unknownCount], [0, 0, 0]);
});

test("a cut list carries a showing X of Y note", () => {
  const notes = [];
  const shown = cappedList("urgent items", Array.from({ length: 14 }, (_, i) => i), 10, notes);
  assert.equal(shown.length, 10);
  assert.deepEqual(notes, ["showing 10 of 14 urgent items; 4 more are not listed"]);
});

test("exactly at the cap is not a cut and earns no note", () => {
  const notes = [];
  assert.equal(cappedList("open work items in detail", Array.from({ length: 20 }, (_, i) => i), 20, notes).length, 20);
  assert.equal(cappedList("urgent items", [], 10, notes).length, 0);
  assert.deepEqual(notes, []);
});

test("pagination reads past the first 50 items", async () => {
  const pages = {
    null: { items: Array.from({ length: 50 }, (_, i) => item(`A-${i}`, "To Do")), nextPageToken: "t2", isLast: false },
    t2: { items: Array.from({ length: 50 }, (_, i) => item(`B-${i}`, "To Do")), nextPageToken: "t3", isLast: false },
    t3: { items: [item("C-1", "Done")], nextPageToken: null, isLast: true },
  };
  const r = await collectPages(async (token) => pages[String(token)], 10);
  assert.equal(r.complete, true);
  assert.equal(r.items.length, 101);
});

test("exactly 50 items on the last page is complete", async () => {
  const r = await collectPages(
    async () => ({ items: Array.from({ length: 50 }, (_, i) => i), nextPageToken: null, isLast: true }),
    10
  );
  assert.equal(r.complete, true);
  assert.equal(r.items.length, 50);
});

test("hitting the page cap reports incomplete instead of pretending", async () => {
  let n = 0;
  const r = await collectPages(async () => ({ items: [n], nextPageToken: `t${++n}`, isLast: false }), 3);
  assert.equal(r.complete, false);
  assert.equal(r.reason, "max-pages");
  assert.equal(r.items.length, 3);
});

test("pagination failing midway keeps what was read and says so", async () => {
  let calls = 0;
  const r = await collectPages(async () => {
    calls += 1;
    if (calls === 1) return { items: [item("A-1", "To Do")], nextPageToken: "t2", isLast: false };
    throw new Error("search returned 500");
  }, 10);
  assert.equal(r.complete, false);
  assert.equal(r.reason, "error");
  assert.deepEqual(r.items.map((i) => i.key), ["A-1"]);
});

test("a repeated page token stops instead of looping", async () => {
  const r = await collectPages(async () => ({ items: [1], nextPageToken: "same", isLast: false }), 10);
  assert.equal(r.complete, false);
  assert.equal(r.reason, "repeated-token");
});
