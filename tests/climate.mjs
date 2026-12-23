import { test } from "node:test";
import assert from "node:assert/strict";
import {
  drainage,
  terrain,
  densityVolume,
  atmosphere,
} from "../frontend/terrain.js";
import { cloudDeck } from "../frontend/sky.js";
const data = {
  points: [
    [0, 1, 0, 1900, 50, 50, 1],
    [1, 0, 0, 830, 40, 15, 0],
    [0, 0, 1, 950, 40, 30, 1],
    [0, -1, 0, -17, 30, 10, 0],
  ],
  faces: [
    [0, 1, 2],
    [1, 2, 3],
  ],
};
test("visual drainage is strictly downhill and stops at sea level", () => {
  const { next, flow } = drainage(data);
  assert.deepEqual(Array.from(next), [1, 3, 3, -1]);
  assert.deepEqual(Array.from(flow), [1, 1, 1, 0]);
  for (let i = 0; i < next.length; i++)
    if (next[i] >= 0) assert(data.points[next[i]][3] < data.points[i][3]);
});
test("replay and clouds share one texture, mobile curves have fewer vertices", () => {
  const view = {
    mobile: { value: true },
    zoom: { value: 0.1 },
    day: { value: 0.57 },
  };
  const lite = terrain(data, view);
  const full = terrain(data, { ...view, mobile: { value: false } });
  assert.equal(lite.material.uniforms.reliefNoise.value, densityVolume());
  assert.equal(cloudDeck(view).material.uniforms.volume.value, densityVolume());
  assert.equal(atmosphere(view).material.uniforms.day, view.day);
  assert(
    lite.children[0].geometry.attributes.position.count <
      full.children[0].geometry.attributes.position.count,
  );
  assert(
    [...full.children[0].geometry.attributes.position.array].every(
      Number.isFinite,
    ),
  );
});
