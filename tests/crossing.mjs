import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { traceRoute, routePanel } from "../frontend/crossing.js";

const state = JSON.parse(
  readFileSync(new URL("../frontend/pacts.json", import.meta.url)),
);
const { control, neighbors } = state.diplomacy;

test("shared borders in the archived congress equal the crossings on its political map", () => {
  const claims = new Map(
    control.claims.map(([v, i]) => [v, state.cities[i].nation]),
  );
  const key = (a, b) => Math.min(a, b) + "/" + Math.max(a, b);
  const contacts = new Set(
    neighbors.filter((n) => n.border).map((n) => key(n.a, n.b)),
  );
  const boundaries = new Set();
  for (const [a, b, lo, hi] of control.cuts) {
    if (lo !== hi) continue;
    assert.ok(claims.has(a) && claims.has(b));
    assert.notEqual(claims.get(a), claims.get(b));
    boundaries.add(key(claims.get(a), claims.get(b)));
  }
  assert.ok(boundaries.size > 0);
  assert.deepEqual(contacts, boundaries);
  assert.ok(neighbors.some((n) => n.journey?.sea && !n.border));
  assert.ok(neighbors.some((n) => n.journey?.mountains));
  assert.ok(neighbors.some((n) => n.journey?.river));
  for (const r of [...neighbors, ...state.routes, ...state.wars]) {
    if (!r.journey) continue;
    const [a, b] = r.towns ?? r.sides ?? [r.a, r.b];
    assert.equal(r.journey.path[0], state.cities[a].tile);
    assert.equal(r.journey.path.at(-1), state.cities[b].tile);
    assert.ok(r.journey.km >= 0 && r.journey.cost >= r.journey.km * 0.6);
  }
});

test("tracing a route in reverse keeps the same border points and leaves neutral gaps unmarked", () => {
  const world = { points: [100, 15, 2100, 1000, 100].map((h) => [0, 0, 0, h]) };
  const state = {
    cities: ["A", "B", "C", "D"].map((name, nation) => ({ name, nation })),
    diplomacy: {
      control: {
        claims: [
          [0, 0],
          [1, 1],
          [2, 2],
          [3, 2],
          [4, 3],
        ],
        cuts: [
          [4, 3, 3000, 3000],
          [1, 2, 2000, 6000],
          [0, 1, 4100, 4100],
        ],
      },
    },
  };
  const n = {
    a: 0,
    b: 3,
    towns: [0, 3],
    km: 415,
    border: false,
    journey: {
      path: [0, 1, 2, 3, 4],
      cost: 660,
      km: 470,
      mountains: true,
      contact: 0.78,
      trade: 0.65,
      military: 0.54,
    },
  };
  const forward = traceRoute(state, n, 0, world),
    backward = traceRoute(state, n, 3, world);
  assert.deepEqual(forward.borders, ["A → B", "C → D"]);
  assert.deepEqual(backward.borders, ["D → C", "B → A"]);
  assert.deepEqual(backward.tiles, [4, 3, 2, 1, 0]);
  assert.deepEqual(n.journey.path, [0, 1, 2, 3, 4]);
  assert.equal(forward.peak, 2100);
  assert.equal(forward.crossings.length, 2);
  for (const [i, x] of forward.crossings.entries()) {
    const y = backward.crossings.at(-i - 1);
    assert.equal(x.i + y.i, 3);
    assert.ok(Math.abs(x.t + y.t - 1) < 1e-9);
  }
  const html = routePanel(forward, n, String);
  assert.match(html, /660 km/);
  assert.match(html, /Contact −22%/);
  assert.match(html, /Attacker supply −46%/);
});
