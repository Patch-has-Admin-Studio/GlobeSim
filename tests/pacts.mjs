import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { relations, network } from "../frontend/dip-map.js";
import { colonies, layout } from "../frontend/colonial.js";
import { decodeSpace } from "../frontend/future.js";

const s = JSON.parse(
  readFileSync(new URL("../frontend/pacts.json", import.meta.url)),
);
const d = s.diplomacy;
const nations = new Set(d.nations.map((n) => n.id));
const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0);

test("the paused diplomacy example has valid capitals, treaty records and a selectable network", () => {
  assert.equal(s.sample, true);
  assert.equal(s.dipSample, true);
  assert.equal(s.speed, 0);
  assert.equal(nations.size, d.nations.length);
  for (const n of d.nations) {
    assert.equal(s.cities[n.capital].nation, n.id);
    assert.equal(
      sum(
        s.cities.filter((c) => c.nation === n.id),
        "n",
      ),
      n.pop,
    );
    assert(s.records[n.id].every((e) => e.year <= s.year && e.text && e.kind));
  }
  for (const { a, b } of [...d.ties, ...d.offers])
    assert(a !== b && nations.has(a) && nations.has(b));
  for (const group of d.groups)
    assert(group.members.every((id) => nations.has(id)));
  // The sample button opens this nation even if the live world has no treaties.
  const graph = relations(d, 10);
  const visible = network(graph, 4);
  assert(visible.nodes.every((id) => nations.has(id)));
  assert(visible.edges.some((e) => e.kind === "War"));
  assert(visible.edges.some((e) => e.kind === "Proxy support"));
});

test("sample wars resolve to bundled annual recordings using city IDs, including occupied cities", () => {
  assert.equal(d.wars.length, s.wars.length);
  assert(d.wars.some((w) => w.sides[0] !== w.a || w.sides[1] !== w.b));
  for (const war of s.wars) {
    const [a, b] = war.sides;
    const frames = s.samples[`timeline?start=${war.started}&a=${a}&b=${b}`];
    assert.equal(frames.length, s.year - war.started + 1);
    assert(
      d.wars.some(
        (w) =>
          w.sides[0] === a && w.sides[1] === b && w.started === war.started,
      ),
    );
    frames.forEach((frame, i) => {
      assert.equal(frame.year, war.started + i);
      assert.deepEqual(frame.sides, war.sides);
    });
    assert.deepEqual(frames.at(-1).coalition, war.coalition);
  }
});

test("sample colonies reconcile to the census and expose reciprocal ties on the map", () => {
  const posts = colonies(s),
    byId = new Map(posts.map((p) => [p.id, p]));
  const space = decodeSpace(s);
  assert.equal(byId.size, s.colonial.posts.length);
  assert.equal(sum(posts, "n") + sum(space.flights, "crew"), space.population);
  assert.equal(space.population + sum(d.nations, "pop"), s.pop);
  for (const post of posts) {
    assert(s.cities[post.home]);
    for (const key of ["ally", "enemy", "partner"])
      if (post[key] != null) assert.equal(byId.get(post[key])?.[key], post.id);
  }
  const rebel = posts.find((p) => p.rebellion);
  assert(rebel);
  assert(layout(posts, rebel, "Allegiance").points.has(rebel.id));
});
