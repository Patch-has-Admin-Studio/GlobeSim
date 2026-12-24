import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "../frontend/vendor/three.module.js";
import {
  capitalArcs,
  layout,
  network,
  proximity,
  relations,
} from "../frontend/dip-map.js";

const nations = Array.from({ length: 960 }, (_, id) => ({
  name: "Nation " + id,
  id,
  pop: id + 1,
  capital: id,
}));

test("small clans meet at borders before formal ties, with the local town first", () => {
  const report = {
    nations,
    ties: [],
    neighbors: [
      { a: 0, b: 3, border: false, km: 190, towns: [0, 3], trust: -4 },
      { a: 1, b: 3, border: true, km: 245, towns: [1, 2], trust: 18 },
      { a: 2, b: 3, border: true, km: 209, towns: [5, 2], trust: 0 },
    ],
  };
  const graph = relations(report, 3);
  const cities = ["A", "B", "C", "D"].map((name) => ({ name }));
  assert.deepEqual(
    graph.neighbors.map(([k]) => k),
    [2, 1, 0],
  );
  assert.deepEqual(network(graph, 3).nodes, [3, 2, 1, 0]);
  assert.equal(graph.direct.get(0).kind, "Nearby contact");
  assert.equal(graph.direct.get(1).kind, "Border contact");
  assert.deepEqual(proximity(graph.direct.get(1), cities, 3), {
    reason: "Shared border",
    distance: "245 km",
    towns: "C ↔ B",
    trust: "Estimated trust +18",
  });
  assert.equal(proximity(graph.direct.get(2), cities, 3).towns, "");
  assert.equal(
    proximity(graph.direct.get(2), cities, 3).trust,
    "Estimated trust 0",
  );
  assert.equal(report.ties.length, 0);
});

test("a border explains existing ties without replacing treaties or wars", () => {
  const treaty = { a: 1, b: 0, kind: "Alliance", trust: 72, until: 100 };
  const report = {
    nations,
    ties: [treaty],
    wars: [{ a: 0, b: 2 }],
    neighbors: [
      { a: 0, b: 1, border: true, km: 311, towns: [3, 4], trust: 72 },
      { a: 0, b: 2, border: false, km: 562, towns: [5, 6], trust: 5 },
    ],
  };
  const graph = relations(report, 0);
  assert.equal(graph.direct.size, 2);
  assert.equal(graph.edges.length, 2);
  assert.equal(graph.direct.get(1).kind, "Alliance");
  assert.equal(graph.direct.get(1).until, 100);
  assert.equal(proximity(graph.direct.get(1), nations, 0).trust, "Trust +72");
  assert.equal(
    proximity(graph.direct.get(1), nations, 0).towns,
    "Nation 3 ↔ Nation 4",
  );
  assert.equal(graph.direct.get(2).kind, "War");
  assert.equal(proximity(graph.direct.get(2), nations, 0).trust, "");
  assert.equal(proximity(treaty, nations, 0), undefined);
  assert.equal(treaty.neighbor, undefined);
});

test("a small mobile network keeps the closest border among distant contacts", () => {
  const graph = relations(
    {
      nations,
      ties: [12, 15, 24, 82].map((b) => ({ a: 0, b, kind: "Trade bloc" })),
      neighbors: [
        { a: 0, b: 1, border: true, km: 120, towns: [0, 1], trust: 2 },
      ],
    },
    0,
  );
  assert.deepEqual(network(graph, 4).nodes, [0, 12, 15, 24, 1]);
  assert.equal(graph.direct.size, 5);
});

test("war, allied support and sponsors replace lower-priority routes without creating self-links", () => {
  const graph = relations(
    {
      nations,
      ties: [
        { a: 1, b: 0, kind: "Rivalry" },
        { a: 2, b: 0, kind: "Alliance" },
        { a: 0, b: 960, kind: "Trade bloc" },
      ],
      groups: [{ name: "League", kind: "Council", members: [0, 2, 4] }],
      wars: [{ a: 0, b: 1, allies: [[2], []], proxies: [[3], []] }],
    },
    0,
  );
  assert.deepEqual(
    [...graph.direct.values()].map((e) => e.kind),
    ["War", "Joint defense", "Proxy support", "Council"],
  );
  assert.equal(graph.edges.length, 4);
  const local = network(graph, 3);
  assert.deepEqual(local.nodes, [0, 1, 2, 3]);
  assert.equal(local.edges.length, 3);
});

test("the network preserves secondary ties without inventing alliances", () => {
  const graph = relations(
    {
      nations,
      ties: [
        { a: 0, b: 1, kind: "Trade bloc" },
        { a: 1, b: 8, kind: "Sanctions" },
      ],
    },
    0,
  );
  const local = network(graph, 3);
  assert.deepEqual(local.nodes, [0, 1, 8, 959]);
  assert.equal(local.edges.length, 2);
  assert(!graph.direct.has(8));
  assert(!graph.direct.has(959));
  const positions = layout(local.nodes, 700, 500);
  assert.deepEqual(positions.get(0), [350, 250]);
  for (const [x, y] of positions.values())
    assert(x >= 0 && x <= 700 && y >= 0 && y <= 500);
});

test("antipodal capitals produce finite arcs and missing cities do not crash historical views", () => {
  const cities = [{ tile: 0 }, { tile: 1 }];
  const graph = relations(
    {
      nations,
      ties: [
        { a: 0, b: 1, kind: "Alliance" },
        { a: 1, b: 2, kind: "Sanctions" },
      ],
    },
    0,
  );
  const point = (i) => new Vector3(i === 0 ? 1 : -1, 0, 0);
  const { arcs } = capitalArcs(graph, cities, point);
  assert.equal(arcs.length, 1);
  const { path } = arcs[0];
  assert(path[0].distanceTo(point(0)) < 1e-6);
  assert(path.at(-1).distanceTo(point(1)) < 1e-6);
  assert(path.every((v) => v.length() > 0.999 && v.length() < 1.08));
});

test("the map and network limit geometry in mature worlds", () => {
  const cities = nations.map((n) => ({ tile: n.id }));
  const graph = relations(
    {
      nations,
      ties: nations.slice(1).map((n) => ({ a: 0, b: n.id, kind: "Alliance" })),
    },
    0,
  );
  assert.equal(network(graph, 12).nodes.length, 13);
  const point = (i) => new Vector3(Math.sin(i), 0, Math.cos(i));
  assert(capitalArcs(graph, cities, point).arcs.length <= 110);
});
