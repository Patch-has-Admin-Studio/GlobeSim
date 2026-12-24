import test from "node:test";
import assert from "node:assert/strict";
import { Quaternion, Vector3 } from "../frontend/vendor/three.module.js";
import { shoreRotation } from "../frontend/bearing.js";

const y = new Vector3(0, 1, 0);
const z = new Vector3(0, 0, 1);
const cell = (dy, dz, h) => [
  ...new Vector3(1, dy, dz).normalize().toArray(),
  h,
];

function checkCoast(world, forward) {
  const q = shoreRotation(world, 0, true);
  assert.ok(Math.abs(q.length() - 1) < 1e-10);
  assert.ok(
    y
      .clone()
      .applyQuaternion(q)
      .distanceTo(new Vector3(1, 0, 0)) < 1e-10,
  );
  assert.ok(z.clone().applyQuaternion(q).distanceTo(forward) < 1e-10);
}

test("a shore faces water, weighting steeper drops and counting shared edges once", () => {
  const world = {
    points: [
      cell(0, 0, 100),
      cell(0.02, 0, -100),
      cell(0, 0.02, 0),
      cell(-0.02, 0, 10),
      cell(0, -0.02, -900),
    ],
    faces: [
      [1, 0, 2],
      [0, 2, 3],
      [2, 4, 3],
    ],
  };
  checkCoast(world, new Vector3(0, 2, 1).normalize());
  // The same topology can have a different coastline in an older frame.
  const points = world.points.slice();
  points[1] = cell(0.02, 0, 20);
  checkCoast({ ...world, points }, z);
});

test("opposite shores or no water use the lowest adjacent slope", () => {
  const world = {
    points: [cell(0, 0, 100), cell(0.02, 0, -50), cell(-0.02, 0, -50)],
    faces: [[0, 1, 2]],
  };
  checkCoast(world, y);
  world.points[1][3] = 60;
  world.points[2][3] = 10;
  checkCoast(world, y.clone().negate());
});

test("inland and isolated tiles retain the original globe rotation", () => {
  const points = [cell(0, 0, 100), cell(0.02, 0, -50), cell(0, 0.02, 10)];
  const expected = new Quaternion().setFromUnitVectors(y, new Vector3(1, 0, 0));
  assert.deepEqual(
    shoreRotation({ points, faces: [[0, 1, 2]] }, 0, false),
    expected,
  );
  assert.deepEqual(shoreRotation({ points, faces: [] }, 0, true), expected);
});
