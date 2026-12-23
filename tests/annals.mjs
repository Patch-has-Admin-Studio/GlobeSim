import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  historicalWorld,
  compare,
  branches,
  unpack,
} from "../frontend/annals.js";
const sample = JSON.parse(
  readFileSync(new URL("../frontend/arana.json", import.meta.url), "utf8"),
);

test("recorded elevations, river flags and fallback are independent of live land", () => {
  assert.deepEqual(
    unpack([255, 255, 202, 30, 81, 23]),
    [-1, 74, 30, 1, 81, 23],
  );
  const base = { points: [[0, 1, 0, 45, 32, 21, 1]], faces: [] };
  const replay = historicalWorld(base, {
    land: new Uint8Array([0, 2, 21, 7, 3, 99]),
  });
  assert.deepEqual(replay.points[0], [0, 1, 0, 512, 21, 7, 0, 3, 99]);
  assert.equal(base.points[0][3], 45);
  assert.equal(historicalWorld(base, {}), base);
});
test("sample flood distinguishes immediate losses from adjacent maps", () => {
  const e = sample.find((x) => x.impact);
  assert(e.frame.year < e.year && e.after.year > e.year);
  assert.equal(e.impact.before[0] - e.impact.after[0], 3524);
  const [a, b] = compare(e.frame, e.after, e.tile);
  assert(a.people > b.people);
  assert.equal(a.realm, "Arana");
  assert(
    sample.every(
      (e) =>
        e.frame.sample && e.frame.cities.every((c) => c.surface.length === 6),
    ),
  );
});
test("dynasty follows recorded parents across successions without merging names", () => {
  const lines = [
    { person: { name: "Jen", house: "Hill", parent: "Ula" } },
    { person: { name: "Ula", house: "Reed" } },
    { person: { name: "Noa", house: "Hill" } },
  ];
  assert.equal(branches(lines, "Reed")[0].child, "Jen");
  assert.deepEqual(
    branches(lines, "Hill").map((r) => r.person.name),
    ["Noa", "Jen"],
  );
  assert.equal(lines[0].person.name, "Jen");
});
test("a new settlement at a ruined site supplies current comparison values", () => {
  const ruins = { tile: 17, n: 0, advances: 9 };
  const [a, b] = compare(
    { cities: [ruins] },
    {
      cities: [
        ruins,
        {
          tile: 17,
          n: 32,
          advances: 1,
          buildings: [5],
          nation: 1,
          name: "New",
        },
      ],
    },
    17,
  );
  assert.equal(a.people, 0);
  assert.equal(b.realm, "New");
  assert.equal(b.homes, 5);
  assert.equal(b.advances, 1);
});
