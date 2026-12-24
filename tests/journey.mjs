import { test } from "node:test";
import assert from "node:assert/strict";
import { journeyInfo, journeyLine } from "../frontend/journey.js";
import { campaignMap, tradeTrail } from "../frontend/strategy.js";
import { Matrix4, Vector3 } from "../frontend/vendor/three.module.js";
import { proximity, relations } from "../frontend/dip-map.js";

const journey = {
  path: [7, 4, 9],
  km: 370,
  cost: 510,
  mountains: true,
  river: true,
  sea: false,
  contact: 0.8,
  trade: 1.07,
  military: 0.73,
};
const cities = [
  { id: 0, name: "Valley", tile: 7 },
  { id: 1, name: "Hill", tile: 9 },
];

test("travel costs and terrain impacts distinguish contact, trade and attacker supply", () => {
  assert.deepEqual(journeyInfo(journey, "contact"), {
    distance: "370 km by route",
    cost: "510 km effective",
    terrain: "Mountains · River",
    effect: "Contact −20%",
  });
  assert.match(journeyLine({ journey }, "trade"), /Cargo capacity \+7%/);
  assert.match(journeyLine({ journey }, "military"), /Attacker supply −27%/);
  assert.match(journeyLine({ blocked: true }, "military"), /No passable route/);
  const standoff = journeyLine(
    { blocked: true, journey: { ...journey, sea: true } },
    "military",
  );
  assert.match(standoff, /370 km by route.*sailing/);
  assert.doesNotMatch(standoff, /−27%/);
  assert.equal(journeyLine({}, "military"), "");
  assert.equal(journeyLine({ journey: null }, "trade"), "");
});

test("neighbor lists keep direct distance distinct from distance traveled", () => {
  const graph = relations(
    {
      nations: [...cities, { id: 2 }],
      ties: [],
      neighbors: [
        { a: 0, b: 1, towns: [0, 1], border: true, km: 180, journey },
        {
          a: 0,
          b: 2,
          towns: [0, 2],
          border: true,
          km: 240,
          journey: { ...journey, km: 285 },
        },
      ],
    },
    0,
  );
  assert.equal(graph.neighbors[0][0], 2);
  assert.equal(
    proximity(graph.direct.get(1), cities, 0).distance,
    "180 km direct",
  );
});

function trace(route, progress) {
  const calls = [];
  const ctx = {
    beginPath() {},
    setLineDash() {},
    stroke() {},
    fill() {},
    moveTo(x, y) {
      calls.push(["move", x, y]);
    },
    lineTo(x, y) {
      calls.push(["line", x, y]);
    },
    arc(x, y) {
      calls.push(["cargo", x, y]);
    },
  };
  const map = { 7: [10, 0], 4: [10, 10], 9: [20, 10] };
  tradeTrail(
    ctx,
    { a: 0, b: 1, ...route },
    cities,
    (i) => map[i],
    null,
    progress,
  );
  return calls;
}

test("cargo follows the server waypoint instead of cutting across the bend", () => {
  assert.deepEqual(trace({ journey }, 0.75), [
    ["move", 10, 0],
    ["line", 10, 10],
    ["line", 20, 10],
    ["cargo", 15, 10],
  ]);
  assert.deepEqual(trace({ journey: { path: [7, 3, 9] } }, 0.5), [
    ["move", 10, 0],
    ["move", 20, 10],
  ]);
  assert.deepEqual(trace({}, 0.5), [
    ["move", 10, 0],
    ["line", 20, 10],
    ["cargo", 15, 5],
  ]);
});

const war = {
  sides: [0, 1],
  journey,
  fronts: [0.5, 0.5, 0.5],
  history: [
    [0.75, 0.75, 0.75],
    [0.5, 0.5, 0.5],
  ],
  forces: [
    [12, 13, 14],
    [21, 22, 23],
  ],
  reinforcements: [1, 1],
};

function campaign(current, frame = null, recorded = null, focus = 0) {
  const strokes = [],
    labels = [],
    arrivals = [];
  let path;
  const ctx = {
    clearRect() {},
    setLineDash() {},
    save() {},
    restore() {},
    fillRect() {},
    strokeRect() {},
    translate() {},
    rotate() {},
    fill() {},
    beginPath() {
      path = [];
    },
    moveTo(x, y) {
      path.push(["move", x, y]);
    },
    lineTo(x, y) {
      path.push(["line", x, y]);
    },
    stroke() {
      strokes.push({ color: this.strokeStyle, path });
    },
    fillText(text) {
      labels.push(text);
    },
    arc(x, y) {
      arrivals.push([x, y]);
    },
  };
  const canvas = { getContext: () => ctx };
  const state = { cities, routes: [], wars: [current] };
  const points = { 7: [-0.2, 0], 4: [0, 0.2], 9: [0.2, 0], 6: [0, -0.2] };
  const point = (i) => new Vector3(...points[i], Math.sqrt(0.96));
  const camera = {
    matrixWorldInverse: new Matrix4(),
    projectionMatrix: new Matrix4(),
  };
  globalThis.innerWidth = 1000;
  globalThis.innerHeight = 800;
  try {
    campaignMap(
      canvas,
      state,
      point,
      camera,
      new Vector3(0, 0, 1),
      focus,
      frame,
      0.2,
      null,
      0,
      "Military",
      false,
      recorded,
    );
  } finally {
    delete globalThis.innerWidth;
    delete globalThis.innerHeight;
  }
  return {
    strokes,
    labels,
    arrivals,
    route: strokes.find((s) => s.color === "#ff765a")?.path,
    front: strokes.find((s) => s.color === "#ffe2a2")?.path,
  };
}

test("selected fronts and approaching troops follow the route for that year", () => {
  const live = campaign(war);
  assert.equal(live.route.length, 3);
  assert.deepEqual(live.front[1], live.route[1]);
  assert.ok(live.front[1][2] < 400);
  assert.equal(live.labels.length, 6);
  assert.equal(live.arrivals.length, 6);
  const earlier = campaign(war, 0);
  assert.ok(earlier.front[1][1] > 500);
  assert.deepEqual(earlier.strokes[1].path[1], earlier.route[1]);
  const replay = campaign(war, 0, {
    ...war,
    journey: { ...journey, path: [7, 6, 9] },
  });
  assert.ok(replay.front[1][2] > 400);
  assert.deepEqual(replay.front[1], replay.route[1]);
  const archive = campaign(war, 0, { ...war, journey: undefined });
  assert.equal(archive.route.length, 2);
  assert.equal(archive.front[1][2], 400);
});

test("blocked campaigns hold at both bases without a march or reinforcement trail", () => {
  const blocked = { ...war, blocked: true, journey: { ...journey, sea: true } };
  for (const view of [campaign(blocked), campaign(war, 0, blocked)]) {
    assert.equal(view.strokes.length, 0);
    assert.equal(view.arrivals.length, 0);
    assert.equal(view.labels.filter((s) => s === "Holding").length, 2);
    assert.ok(
      view.labels.includes("Center 13") && view.labels.includes("Center 22"),
    );
  }
  const overview = campaign(war, null, null, null);
  assert.equal(overview.route.length, 3);
  assert.equal(overview.front, undefined);
});
