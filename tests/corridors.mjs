import { test } from "node:test";
import assert from "node:assert/strict";
import { corridors } from "../frontend/corridors.js";
import { traceRoute, routePanel } from "../frontend/crossing.js";
import { journeyLine } from "../frontend/journey.js";

const cities = ["Northport", "Ridge", "Southport"].map((name, nation) => ({
  name,
  nation,
  tile: nation,
  n: 4000,
}));
const nations = ["West", "Inland", "East"].map((name, id) => ({
  name,
  id,
  capital: id,
}));
const a = [1, 0, 0, 0, 0, 0, 0, 0];
const state = {
  cities,
  routes: [{ a: 0, b: 2 }],
  diplomacy: {
    nations,
    neighbors: [{ a: 0, b: 1 }],
    control: {
      claims: [
        [0, 0],
        [1, 1],
        [2, 2],
      ],
      cuts: [
        [0, 1, 5000, 5000],
        [1, 2, 5000, 5000],
      ],
    },
  },
  corridors: {
    towns: [
      {
        stock: a,
        imports: a,
        exports: a,
        supplier: [2],
        dependency: [0.4],
        produced: a,
        grid: 0,
        demand: 1,
        generation: 0.8,
        power: 0.8,
      },
    ],
    goods: [
      "Oil",
      "Coal",
      "Copper",
      "Uranium",
      "Rare earths",
      "Fuel",
      "Components",
      "Machinery",
    ],
    chokes: [
      { tile: 55, owner: 0, kind: "Pass", closed: false, traffic: 2 },
      { tile: 99, owner: 1, kind: "Canal", closed: true, traffic: 0 },
    ],
    links: [
      {
        a: 0,
        b: 2,
        rail: true,
        bridge: true,
        since: 25,
        operator: "Northport Carriers",
      },
    ],
    currency: [
      { nation: 0, name: "West crown", rate: 2, shares: a },
      { nation: 1, name: "Inland mark", rate: 1, shares: a.map(() => 0) },
    ],
    access: [{ a: 1, b: 0, mode: "Army access", until: 70 }],
    freight: [
      { from: 2, to: 0, quantity: 12, price: 24, kind: 0, carrier: 2, due: 51 },
    ],
    deposits: [{ owner: 0, kind: 0, remaining: 85 }],
  },
};
test("economic council connects projects, treaties, strategic resources and carrier operations", () => {
  const html = corridors(state, 0);
  for (const text of [
    "Railway · Bridge",
    "Northport Carriers",
    "80% of electricity",
    "Inland mark · 2",
    "Dominant supplier",
    "Last supplier Southport",
    'data-act="Seal 55"',
    "Army access",
    "Due 51",
    'data-to="corridor-target"',
    'data-to="corridor-government"',
  ])
    assert.ok(html.includes(text), text);
  assert.doesNotMatch(html, /Reopen 99|undefined|NaN/);
  assert.doesNotMatch(corridors({ cities }, 0), /data-act/);
});
test("military access can be directional, and the toll still applies to a commercial path", () => {
  const world = { points: cities.map(() => [0, 0, 0, 100]) };
  const journey = {
    path: [0, 1, 2],
    cost: 212,
    km: 200,
    works: ["Rail", "Bridge"],
    tolls: [[1, 4]],
    denied: [[0, 1]],
    contact: 0.9,
    trade: 0.92,
    military: 0.77,
  };
  const n = { a: 0, b: 2, km: 180, towns: [0, 2], journey };
  const go = routePanel(traceRoute(state, n, 0, world), n, String);
  const back = routePanel(traceRoute(state, n, 2, world), n, String);
  assert.match(go, /Army passage denied by Inland/);
  assert.match(go, /Transit fees · Inland 4%/);
  assert.match(back, /Attacker supply −23%/);
  assert.doesNotMatch(back, /denied/);
  assert.match(journeyLine({ journey }, "trade"), /Rail · Bridge · Transit 4%/);
});
