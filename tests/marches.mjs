import test from "node:test";
import assert from "node:assert/strict";
import {
  roster,
  subdivision,
  sectorFrame,
  battleEdges,
  homeFront,
} from "../frontend/front.js";
import { condition } from "../frontend/marches.js";
import { readFileSync } from "node:fs";

const total = (a) => a.reduce((x, y) => x + y, 0);
function report() {
  const strength = [
    [1223, 331, 741],
    [240, 990, 1301],
  ];
  const line = {
    strength,
    shared: true,
    assignments: [{ 0: [4, 2] }, {}],
    goals: [0, 2],
    lines: [
      [4, 1],
      [4, 2],
      [5, 2],
    ].map((edge) => ({
      edge,
      deployed: [
        [0, 0, 0],
        [0, 0, 0],
      ],
      ground: "River",
      active: true,
      supply: [0.8, 0.2],
    })),
  };
  for (let side = 0; side < 2; side++)
    for (const b of roster(line, side))
      line.lines[b.k].deployed[side][b.wing] += b.n;
  for (const l of line.lines)
    l.steps = Array.from({ length: 4 }, (_, q) => ({
      wings: l.deployed.map((g) =>
        g.map((n) => Math.floor(n * (1 - q * 0.08))),
      ),
      position: 0.4 + q * 0.05,
    }));
  return { line, theater: { commands: [{}, {}] }, forces: strength };
}
test("Posted battalions and command objectives respect the recorded wing totals", () => {
  const w = report(),
    l = w.line;
  assert.equal(roster(l, 0)[0].k, 1);
  assert.equal(roster(l, 1)[0].k, 1);
  for (const q of [0, 1, 2, 3])
    for (const side of [0, 1]) {
      const all = roster(l, side, q);
      assert.equal(total(all.map((b) => b.n)), total(l.strength[side]));
      for (const [index, sector] of l.lines.entries())
        for (const wing of [0, 1, 2]) {
          const rows = all.filter((b) => b.k === index && b.wing === wing);
          const sections = rows
            .flatMap((b) => subdivision(b.alive, 120))
            .flatMap((n) => subdivision(n, 30))
            .flatMap((n) => subdivision(n, 10));
          assert.equal(total(sections), sector.steps[q].wings[side][wing]);
          assert(sections.every((n) => n > 0 && n <= 10));
        }
    }
});
test("Quarter selection is read only. Older years keep their annual report", () => {
  const w = report(),
    before = JSON.stringify(w);
  const r = sectorFrame(w, 1, 1);
  assert.equal(r.theater.terrain[1], "River crossing");
  assert.equal(r.fronts[0], 0.45);
  assert.equal(JSON.stringify(w), before);
  const annual = { forces: w.forces };
  assert.equal(sectorFrame(annual, 0, 2), annual);
});
test("Offscreen borders and old saves without new offices are safe", () => {
  const w = report();
  w.line.prior = [[1, 2]];
  const ctx = { save() {}, restore() {}, setLineDash() {} };
  assert(battleEdges(ctx, w, {}, () => null, true, 0.01));
  assert(!battleEdges(ctx, {}, {}, () => null, false, 1));
  assert.equal(homeFront({}, 2), "");
});
test("Closures and isolation take precedence over a strong rural claim", () => {
  const d = [1, 2, 3, 2, 87, true, 5, 15, 6];
  assert.equal(condition(d, 14), "Closed");
  assert.equal(condition(d, 15), "Isolated");
  d[8] = 0;
  assert.equal(condition(d, 15), "Administered");
});
test("All power descriptions include target rules and duration", () => {
  const rows = readFileSync(
    new URL("../src/powers.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\r?\n/)
    .map((l) => l.split("|"));
  assert.equal(new Set(rows.map((r) => r[1])).size, rows.length);
  assert(rows.every((r) => r.length === 5 && r.every(Boolean)));
  assert(rows.some((r) => r[1] === "Guide migration"));
});
