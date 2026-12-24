import { test } from "node:test";
import assert from "node:assert/strict";
import { territory, controlTable } from "../frontend/territory.js";
import { terrain } from "../frontend/terrain.js";

const world = {
  points: [
    [1, 0, 0, 120, 30, 40, 0],
    [0, 1, 0, 240, 60, 40, 0],
    [0, 0, 1, 450, 30, 30, 0],
    [0, 0, -1, -10, 40, 20, 0],
  ],
  faces: [
    [0, 1, 2],
    [1, 0, 3],
  ],
};

function frame(claims, cuts) {
  return {
    cities: [0, 1, 2, 0].map((nation, tile) => ({
      nation,
      tile,
      trade: 0.2,
      damage: 0,
      n: 60,
    })),
    wars: [],
    diplomacy: { control: { claims, cuts } },
  };
}

// Trace from the face junction to a point in barycentric coordinates.
// The shader's curvature vanishes at the edge, so this tests the exact
// position and order of every transition on both incident faces.
function owner(table, face, w) {
  const start = face * 16;
  if (!table[start + 3]) return 0;
  const ratios = w.map((x, i) => x / table[start + i]);
  const s = Math.min(...ratios);
  const k = ratios.indexOf(s),
    b = (k + 2) % 3;
  const slot = start + 4 * (1 + k);
  const [aCode, bCode, lo, hi] = table.slice(slot, slot + 4);
  const d = w[b] - s * table[start + b];
  if (lo < 0 || d <= (1 - s) * lo) return aCode;
  return d >= (1 - s) * hi ? bCode : 0;
}

test("oppositely wound faces agree down to one ten-thousandth of an edge", () => {
  for (const [lo, hi] of [
    [3957, 3957],
    [3957, 7043],
    [3957, 3958],
  ]) {
    const state = frame(
      [
        [0, 0],
        [1, 1],
      ],
      [
        [0, 1, lo, hi],
        [0, 2, 4100, 10000],
        [1, 2, 6200, 10000],
        [3, 0, 0, 7600],
        [1, 3, 2000, 10000],
      ],
    );
    const t = controlTable(state, world);
    const a = t[12],
      b = t[13];
    assert.ok(a > 0 && b > 0 && a !== b);
    for (const step of [0.5, lo - 0.5, lo + 0.5, hi - 0.5, hi + 0.5, 9999.5]) {
      const x = step / 10000;
      const expected = step < lo ? a : step > hi ? b : 0;
      assert.equal(owner(t, 0, [1 - x, x, 0]), expected);
      assert.equal(owner(t, 1, [x, 1 - x, 0]), expected);
    }
  }
});

test("a lone settlement only contributes one crossing on each outgoing edge", () => {
  const t = controlTable(
    frame(
      [[0, 0]],
      [
        [0, 1, 3000, 10000],
        [2, 0, 0, 5000],
        [0, 3, 1100, 10000],
      ],
    ),
    world,
  );
  assert.deepEqual(
    [...t.slice(0, 3)].map((x) => Math.round(x * 100)),
    [60, 15, 25],
  );
  assert.equal(owner(t, 0, [0, 0.5, 0.5]), 0);
  assert.equal(owner(t, 0, [0.699, 0.301, 0]), 0);
  assert.equal(owner(t, 0, [0.701, 0.299, 0]), t[12]);
  assert.equal(owner(t, 1, [0, 0.889, 0.111]), 0);
  assert.equal(owner(t, 1, [0, 0.891, 0.109]), t[12]);
});

test("three nations meet inside the face and a same-country notch remains neutral", () => {
  const triple = controlTable(
    frame(
      [
        [0, 0],
        [1, 1],
        [2, 2],
      ],
      [
        [0, 1, 2500, 2500],
        [1, 2, 4000, 4000],
        [2, 0, 9000, 9000],
        [0, 3, 7300, 10000],
        [1, 3, 4200, 10000],
      ],
    ),
    world,
  );
  assert.deepEqual(
    [...triple.slice(0, 3)].map((x) => Math.round(x * 300)),
    [165, 85, 50],
  );
  assert.equal(new Set([triple[4], triple[8], triple[12]]).size, 3);
  const same = controlTable(
    frame(
      [
        [0, 0],
        [1, 3],
        [2, 0],
      ],
      [
        [0, 1, 3000, 7300],
        [0, 3, 3500, 10000],
        [1, 3, 4200, 10000],
      ],
    ),
    world,
  );
  assert.equal(same[12], same[13]);
  assert.equal(owner(same, 0, [0.5, 0.5, 0]), 0);
  assert.equal(owner(same, 0, [0, 0.5, 0.5]), same[12]);
  assert.ok(same[2] > 0 && same[2] < 0.1);
  assert.ok(Math.abs(same[0] + same[1] + same[2] - 1) < 1e-6);
});

test("the globe reuses textures, falls back for old frames and releases GPU data", () => {
  const view = { zoom: { value: 1 }, day: { value: 1 } };
  const globe = terrain(world, view);
  assert.equal(globe.geometry.index, null);
  assert.equal(
    globe.geometry.attributes.position.count,
    world.faces.length * 3,
  );
  assert.equal(globe.material.uniforms.controlFaces, view.controlFaces);
  const state = frame(
    [[0, 0]],
    [
      [0, 1, 2000, 10000],
      [0, 2, 2000, 10000],
      [0, 3, 1000, 10000],
    ],
  );
  territory(state, world, view, "Political");
  const texture = view.controlFaces.value;
  let released = 0;
  const watch = (t) => t.addEventListener("dispose", () => released++);
  watch(texture);
  assert.equal(view.hasControl.value, true);
  assert.ok(texture.image.data.some((v) => v !== 0));
  territory(frame([], []), world, view, "Political");
  assert.equal(view.controlFaces.value, texture);
  assert.ok(texture.image.data.every((v) => v === 0));
  territory(state, world, view, "Trade");
  assert.equal(view.hasControl.value, false);
  assert.equal(view.controlFaces.value, null);
  assert.equal(released, 1);
  territory({ ...state, diplomacy: {} }, world, view, "Political");
  assert.equal(view.hasControl.value, false);
  watch(view.territories.value);
  watch(view.sites.value);
  territory(state, world, view, "Political");
  assert.equal(released, 3);
  watch(view.controlFaces.value);
  globe.material.dispose();
  assert.equal(released, 4);
  assert.equal(view.controlFaces.value, null);
  assert.equal(view.hasControl.value, false);
  globe.geometry.dispose();
  globe.children[0].geometry.dispose();
  globe.children[0].material.dispose();
});
