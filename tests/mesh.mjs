import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeMesh, touchZoom } from "../frontend/mesh.js";

test("compact globe preserves triangle indices, signed altitude and river flag", () => {
  const bytes = new ArrayBuffer(8 + 3 * 18 + 6),
    v = new DataView(bytes);
  v.setUint32(0, 3, true);
  v.setUint32(4, 1, true);
  for (let i = 0; i < 3; i++) {
    v.setFloat32(8 + i * 16, 0.99999994, true);
    v.setUint16(62 + 2 * i, i, true);
  }
  new Uint8Array(bytes, 44, 6).set([255, 255, 128 + 32, 42, 87, 28]);
  const { points, faces } = decodeMesh(bytes);
  assert.deepEqual(faces, [[0, 1, 2]]);
  assert.deepEqual(points[0], [1, 0, 0, -1, 32, 42, 1, 87, 28]);
  assert.deepEqual(points[2].slice(0, 3), [0, 0, 1]);
  assert.throws(() => decodeMesh(bytes.slice(0, 66)), /Incomplete/);
});
test("a two-finger spread zooms in, reverses and resets on suspension", () => {
  let goal = 1;
  const pinch = touchZoom((f) => (goal *= f));
  const p = (pointerId, clientX) => ({
    pointerId,
    clientX,
    clientY: 5,
    pointerType: "touch",
  });
  assert.equal(pinch.start(p(1, 20)), false);
  assert.equal(pinch.start(p(2, 80)), true);
  pinch.move(p(2, 140));
  assert.equal(goal, 0.5);
  pinch.move(p(2, 80));
  assert.equal(goal, 1);
  pinch.end(p(1, 20));
  assert.equal(pinch.move(p(2, 50)), false);
  pinch.reset();
  assert.equal(pinch.start(p(3, 60)), false);
  assert.equal(pinch.start({ pointerType: "mouse" }), false);
});
