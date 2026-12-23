import test from "node:test";
import assert from "node:assert/strict";
import * as T from "../frontend/vendor/three.module.js";
import { parcels, portTraffic, reserved } from "../frontend/industry.js";
import { plan, position } from "../frontend/streets.js";

function region(zone, level, forest) {
  return {
    zone,
    tile: { river: true, ore: 0.9, forest },
    ecosystem: { populations: [{ biomass: forest }] },
    life: { town: { boats: 8, catch: 5 } },
    city: { district: { level, counts: [6, 1, 1, 1, 2] } },
  };
}
const c = { tile: 31895, n: 24000, work: [0, 0, 0, 0, 0, 8] };
test("coast, woodland and rivers constrain worksites", () => {
  const grass = parcels(c, region("Plains", 2, 0), 54);
  assert.ok(!grass.fish && !grass.timber && !grass.salt && !grass.shipyard);
  const harbor = parcels(c, region("Coast", 3, 0.71), 54);
  assert.ok(!!harbor.shipyard && !!harbor.salt && !!harbor.timber);
  assert.ok(harbor.fish.z > 68 && harbor.farm.x < 0 && harbor.ore.z < -54);

  assert.ok(reserved(harbor, harbor.timber.x, harbor.timber.z));
});
test("fishing vessels remain offshore at all phases of the trip", () => {
  for (const level of [0, 3]) {
    const d = region("Coast", level, 0.6),
      sites = parcels(c, d, 54);
    const root = { userData: { sites } },
      scene = new T.Group(),
      motion = [];
    portTraffic(root, c, d, scene, motion);
    assert.ok(scene.children.length >= 2);
    for (let i = 0; i < 200; i++) {
      motion.forEach((fn) => fn(i * 0.5));
      for (const boat of scene.children) {
        assert.ok(boat.position.z > sites.fish.z + 1.5);
        assert.ok(Number.isFinite(boat.position.x));
      }
    }
  }
});
test("a student travels between a home, school, market and recreation", () => {
  const lots = [0, 1, 3, 6].map((k, i) => ({
    k,
    x: i * 12 + 2,
    z: -2,
    angle: 0,
  }));
  const [r] = plan(
    lots,
    [
      {
        id: 4,
        member: 0,
        home: 0,
        workplace: 0,
        ward: 0,
        role: 1,
        student: true,
        transit: true,
      },
    ],
    false,
  );
  assert.deepEqual(
    r.stops.map((s) => s.k),
    [0, 1, 6, 3, 0],
  );
  assert.equal(position(r, 7.5).activity, "Taking transit");
  assert.equal(position(r, 11).activity, "In class");
  assert.equal(position(r, 16.5).activity, "Shopping");
  assert.equal(position(r, 19).activity, "Recreation");
  assert.equal(position(r, 22).activity, "Home");
  for (let t = 0; t < 24; t += 0.02)
    assert.ok(Number.isFinite(position(r, t).x));
});
