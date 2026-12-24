import test from "node:test";
import assert from "node:assert/strict";
import {
  alignment,
  graph,
  roadKey,
  roadDetail,
  routeDetail,
  loads,
  ratio,
} from "../frontend/transport.js";
import { approachPaths, approachMeshes } from "../frontend/countryside.js";
import { fromRoll, breakdown, inspectRolls } from "../frontend/service.js";

test("road and railway alignments stay continuous and are reversible", () => {
  const world = {
    points: [
      [1, 0, 0, 210],
      [Math.cos(0.02), Math.sin(0.02), 0, 590],
      [1, 0.01, 0.018, 2400],
      [1, 0.01, -0.018, 60],
    ],
    faces: [
      [0, 1, 2],
      [1, 0, 3],
    ],
  };
  for (const rail of [true, false]) {
    const f = alignment(world, 0, 1, rail);
    assert.deepEqual(f, alignment(world, 1, 0, rail).reverse());
    assert.equal(f[0].z, 0);
    assert.equal(f.at(-1).z, 0);
    assert.ok(f.some((p) => Math.abs(p.z) > 0.0001));
    assert.ok(f.every((p, i) => !i || p.distanceTo(f[i - 1]) < 0.003));
  }
});
test("reported trips match the traffic year even after a reroute", () => {
  const e = [3, 4, 1, 25, 20, 10, 4, 2, 2];
  const s = {
    cities: [
      { name: "A", tile: 3, n: 8 },
      { name: "B", tile: 5, n: 9 },
    ],
    routes: [{ a: 0, b: 1, journey: { km: 31, path: [3, 6, 5] }, flows: [5] }],
    network: {
      edges: [e, [4, 5, 5, 250, 20, 0, 4, 0, 0]],
      trips: [
        [0, 1, 25, 39, [3, 4, 5], 0, 20],
        [1, 0, 12, 0, [4, 3], 3, 10],
        [3, 1, 25, 0, [3, 4, 5], 4, 4],
      ],
    },
    wars: [],
    land: { sites: [[3, 1, 4, 1]] },
  };
  assert.equal(loads(e), 36);
  assert.equal(ratio(e), 36 / 25);
  const g = graph(s);
  assert.equal(g.through.get(roadKey(4, 3)).length, 3);
  assert.ok(!g.through.has(roadKey(3, 6)));
  const text = roadDetail(s, 3, 4);
  assert.match(text, /Reinforcements/);
  assert.match(text, /Mine/);
  assert.match(routeDetail(s, 0, 1), /Planned detour/);
  assert.match(routeDetail(s, 3, 1, 4), /Visit region 3/);
});
test("city approaches leave through streets and tracks and stay on shore", () => {
  for (const extent of [18, 90, 162]) {
    const shore = (x) => extent + 22 + Math.cos(x / 25) * 6;
    const exits = [
      { x: -1, z: 0.14, other: 54, rail: true, road: true, bridge: true },
      { x: 0.3, z: 1, other: 44, road: true },
    ];
    const routes = approachPaths(exits, extent, {
      region: { shore },
      floor: () => 0,
      river: () => -extent - 7,
    });
    assert.equal(routes.length, 3);
    assert.equal(routes[0].points[0][0], -extent);
    assert.equal(routes[0].points[0][2], 0);
    assert.equal(routes[1].points[0][0], -1.14);
    assert.ok(routes[0].points.some((p) => p[3] && p[1] > 0.2));
    for (const r of routes)
      for (const [x, y, z] of r.points) {
        assert.ok(z <= shore(x) - 4);
        assert.ok(Math.max(Math.abs(x), Math.abs(z)) >= extent - 0.01);
      }
    let count = 0;
    approachMeshes(routes, true, (...args) => {
      count++;
      assert.ok(args.every(Number.isFinite));
    });
    assert.ok(count > 200);
  }
});
test("quarterly losses and section totals agree with the battalion roll", () => {
  const data = {
    roles: ["Engineers"],
    rows: [[12, 2, 1, 582, [2, 5, 1, 2], 0, 3]],
  };
  assert.equal(fromRoll(data, 0)[0].alive, 580);
  const end = fromRoll(data, 3)[0];
  assert.equal(end.role, "Engineers");
  let a = Array(60).fill(10);
  a.splice(57, 3, 2, 0, 0);
  const [companies, platoons, sections] = breakdown(a, 4, 3);
  const total = (arr) => arr.reduce((x, y) => x + y, 0);
  assert.equal(total(companies), end.alive);
  assert.equal(total(platoons), companies[4]);
  assert.equal(total(sections), platoons[3]);
});
test("the viewer skips old archives and shares requests across quarter changes", async () => {
  const query = [];
  let refreshed = 0;
  const inspect = inspectRolls(
    async (path) => {
      query.push(path);
      return { rows: [52] };
    },
    () => refreshed++,
  );
  const frame = { started: 3, year: 4, sides: [7, 8] };
  assert.equal(inspect(frame, 0), null);
  frame.line = { register: true };
  inspect(frame, 0, 0);
  inspect(frame, 0, 0);
  await Promise.resolve();
  assert.equal(refreshed, 1);
  assert.deepEqual(inspect(frame, 0, 0).rows, [52]);
  assert.deepEqual(query, ["muster?start=3&a=7&b=8&year=4&side=0&unit=0"]);
});
