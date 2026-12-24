import test from "node:test";
import assert from "node:assert/strict";
import { forces, corridor, drawForces } from "../frontend/forces.js";
import { fieldView } from "../frontend/field.js";
import { dispatch } from "../frontend/operations.js";

function fixture() {
  const towns = [0, 1, 2].map(() => ({
    depot: 2,
    arsenal: 1,
    guns: 1,
    port: 1,
    stock: 7,
    graves: 87,
  }));
  const cities = towns.map((_, i) => ({
    name: ["Acre", "Bluff", "Cliff"][i],
    n: 1000,
    nation: i % 2,
    fort: 0.75,
  }));
  const units = [0, 1].flatMap((home) =>
    [0, 1, 2, 3].map((lane) => ({
      id: home * 4 + lane,
      lane,
      home,
      target: 1 - home,
      path: home ? [4, 3, 2, 1, 0] : [0, 1, 2, 3, 4],
      progress: 0.4,
      kind: lane === 3 ? "Fleet" : "Army",
      morale: 0.8,
      troops: 200,
      supply: 1,
      order: "Advance",
      ships: 2,
    })),
  );
  const convoys = [
    { home: 0, target: 1, path: units[0].path, amount: 3.25, progress: 0.25 },
  ];
  const ops = {
    units,
    convoys,
    contact: [true, true, false],
    sea: true,
    aims: ["Resources", "Buffer zone"],
    orders: ["Bombard", "Dig in"],
    fatigue: [0.2, 0.1],
    delivery: [3, 2],
    landing: [true, false],
    bombard: [true, false],
    trenches: [
      [0.4, 0.7, 0.3],
      [0.6, 0.65, 0.75],
    ],
    guns: [2, 1],
    depots: [2, 1],
    graves: [40, 87],
    fort: [0.5, 0.8],
    actions: [],
  };
  const war = {
    started: 1,
    year: 3,
    sides: [0, 1],
    fronts: [0.5, 0.54, 0.6],
    forces: [
      [100, 200, 100],
      [120, 240, 120],
    ],
    supply: [0.8, 0.75],
    history: [
      [0.5, 0.5, 0.5],
      [0.5, 0.54, 0.6],
    ],
    operations: ops,
    theater: {
      terrain: ["Strait", "River crossing", "Mountain pass"],
      commands: [
        { navy: true, armor: true },
        { navy: true, armor: false },
      ],
    },
    journey: { path: units[0].path },
  };
  return {
    year: 3,
    cities,
    wars: [war],
    routes: [],
    forces: { units, convoys, towns, terms: [], occupations: [], battles: [] },
  };
}

test("military reports show route, readiness and valid peace choices", () => {
  const state = fixture();
  const w = state.wars[0];
  const html = forces(state, 0);
  assert.match(html, /2 of 3 fronts/);
  assert.match(html, /data-act="Offer payments"/);
  assert.doesNotMatch(html, /data-act="Offer border"/);
  assert.doesNotMatch(html, /NaN|undefined/);
  assert.match(dispatch(w, null, state.cities), /Landing/);
  w.operations.offer = { from: 1, year: 2, terms: "Buffer zone" };
  assert.match(forces(state, 0), /data-act="Accept terms"/);
  assert.doesNotMatch(forces(state, 1), /data-act="Accept terms"/);
  w.blocked = true;
  assert.equal(corridor(w, []), "");
  assert.match(dispatch(w, null, state.cities), /holding/);
  assert.match(forces({ cities: state.cities }, 0), /no military records/);
});

test("force markers follow the saved route and skip hidden legs", () => {
  const state = fixture(),
    hits = [];
  const ctx = new Proxy(
    { translate: (x, y) => hits.push([x, y]) },
    { get: (t, k) => t[k] || (() => {}) },
  );
  drawForces(ctx, state, (t) => ({ x: t * 10, y: t * 100 }));
  assert.equal(hits.length, 9);
  assert.equal(hits[0][0], 16);
  assert.equal(hits.at(-1)[0], 10);
  hits.length = 0;
  drawForces(ctx, state, (t) => (t === 2 ? null : [t * 10, t * 100]));
  assert.deepEqual(hits, [[10, 100]]);
});

test("tactical renderer draws both battle and approach without invalid transforms", () => {
  const old = {
    document: globalThis.document,
    innerWidth: globalThis.innerWidth,
    innerHeight: globalThis.innerHeight,
  };
  const renderer = {
    shadowMap: {},
    render(scene) {
      for (const o of scene.children.filter((o) => o.instanceMatrix)) {
        assert.ok(o.count <= o.instanceMatrix.count);
        assert.ok(o.instanceMatrix.array.every(Number.isFinite));
      }
    },
  };
  const tags = [];
  try {
    Object.assign(globalThis, {
      innerWidth: 1100,
      innerHeight: 800,
      document: {
        body: { append() {} },
        createElement: (kind) => {
          const el = { style: {}, append() {}, remove() {} };
          if (kind === "button") tags.push(el);
          return el;
        },
        getElementById: () => ({
          getBoundingClientRect: () => ({ left: 765, top: 440 }),
        }),
      },
    });
    const w = fixture().wars[0],
      field = fieldView(renderer, w, () => {});
    field.render(1200);
    globalThis.innerWidth = 402;
    w.forces = [
      [56403, 117348, 55518],
      [22430, 25125, 9197],
    ];
    field.render(1300);
    for (let i = 0; i < 6; i += 2) {
      const [a, b] = tags.slice(i, i + 2);
      assert.ok(parseFloat(b.style.left) - parseFloat(a.style.left) >= 72);
    }
    field.sector(1);
    w.blocked = true;
    field.update(w);
    field.render(1600);
    field.dispose();
  } finally {
    Object.assign(globalThis, old);
  }
});
