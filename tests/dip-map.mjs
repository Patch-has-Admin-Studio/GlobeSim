import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "../frontend/vendor/three.module.js";
import {
  capitalArcs,
  layout,
  network,
  relations,
} from "../frontend/dip-map.js";

const nations = Array.from({ length: 960 }, (_, id) => ({
  name: "Nation " + id,
  id,
  pop: id + 1,
  capital: id,
}));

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
