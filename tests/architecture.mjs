// Run with node --experimental-default-type=module --test tests/architecture.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { builder, heritage, forms } from "../frontend/architecture.js";

function profile(branch, zone, level, dry = false) {
  return heritage(
    {
      lineage: branch * 64 + 1,
      dialect: branch,
      era: [0, 1, 3, 7, 16][level],
      traits: Array(9).fill(0.3),
    },
    {
      zone,
      city: {
        district: {
          level,
          material: "Stone",
          tint: branch % 6,
          roof: dry ? "Flat" : "Gabled",
        },
      },
    },
  );
}
function render(p, k) {
  const parts = [],
    lot = { x: 2, z: -3, k };
  builder((...a) => parts.push(a), p)(lot, 2, 0.45, () => 0.21);
  assert.ok(lot.height > 0);
  for (const [shape, x, y, z, w, h, d, col, yaw, roll] of parts) {
    assert.ok([x, y, z, w, h, d, yaw, roll].every(Number.isFinite), shape);
    assert.ok(w > 0 && h > 0 && d > 0);
    assert.ok(col !== undefined);
  }
  return parts;
}
test("ten traditions produce reproducible, distinct silhouettes", () => {
  const types = new Map();
  for (const zone of ["Coast", "Highlands", "Plains"]) {
    for (const b of [0, 1, 2]) {
      const p = profile(b, zone, 0);
      types.set(p.style, p);
      assert.equal(profile(b, zone, 4).style, p.style);
      assert.deepEqual(render(p, 0), render(p, 0));
    }
  }
  types.set("court", profile(1, "Plains", 0, true));
  assert.equal(types.size, 10);
  const signatures = new Set();
  for (const p of types.values()) {
    signatures.add(JSON.stringify(render(p, 0).map((a) => a.slice(0, 7))));
  }
  assert.equal(signatures.size, 10);
  for (const g of Object.values(forms())) {
    g.computeBoundingBox();
    assert.ok(Math.abs(g.boundingBox.max.y - 0.5) < 1e-5);
    assert.ok(Math.abs(g.boundingBox.min.y + 0.5) < 1e-5);
    g.dispose();
  }
});
test("geometry for every era, region and service is finite", () => {
  for (let level = 0; level < 5; level++)
    for (let branch = 0; branch < 3; branch++)
      for (const zone of ["Coast", "Plains", "Highlands"])
        for (let k = 0; k < 15; k++) render(profile(branch, zone, level), k);
});

test("automated workshops replace the smokestacks with a production line", () => {
  const p = profile(1, "Plains", 4);
  const workshop = render(p, 2);
  const factory = render({ ...p, automation: 0.8 }, 2);
  assert.ok(factory.length > workshop.length);
  assert.ok(factory.some((row) => row[7] === 0xf79324));
  assert.ok(!factory.some((row) => row[7] === 0x914d39));
});
