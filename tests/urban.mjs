import test from "node:test";
import assert from "node:assert/strict";
import {
  urbanPlan,
  layoutLot,
  drawRoads,
  drawParks,
  zoneLots,
} from "../frontend/urban.js";
import { plan, position, wardAt } from "../frontend/streets.js";
const c = { tile: 31895 };
function region(zone, river) {
  return {
    zone,
    tile: { river, rain: 0.64 },
    city: { district: { material: "Stone" } },
  };
}
test("street curves change with region and always meet the industrial approaches", () => {
  const coast = urbanPlan(c, region("Coast", false), 8);
  const river = urbanPlan(c, region("Plains", true), 8);
  const mountain = urbanPlan(c, region("Highlands", false), 8);
  assert.notDeepEqual(coast.map(23, 34), river.map(23, 34));
  assert.deepEqual(coast.lots, urbanPlan(c, region("Coast", false), 8).lots);
  assert(mountain.parks.some((p) => p.kind === "ridge"));
  for (const city of [coast, river, mountain]) {
    assert(city.parks.some((p) => p.kind === "square"));
    for (const [x, z] of [
      [96, 6],
      [-96, 0],
      [0, 130],
      [12, -96],
    ]) {
      assert.deepEqual(city.map(x, z), [x, z]);
    }
    let segments = 0;
    drawRoads(city, true, (...coords) => {
      assert(coords.every(Number.isFinite));
      segments++;
    });
    assert(segments > 100);
    drawParks(
      city,
      (type, ...coords) => assert(coords.every(Number.isFinite)),
      region("Coast", false),
    );
    for (const l of city.lots) {
      const { x, z, yaw } = layoutLot(city, l);
      assert([x, z, yaw].every(Number.isFinite));
      assert.equal(wardAt(x, z), wardAt(l.gx, l.gz));
      assert.equal(city.map(1.25, z)[0], 1.25);
    }
  }
});
test("settlements taper to woodlots without losing their industrial approaches", () => {
  for (const blocks of [7, 13]) {
    const city = urbanPlan(c, region("Coast", false), blocks);
    const { edge, fringe, parks } = city;
    assert.equal(fringe(0, 0), 0);
    assert.equal(fringe(edge, edge), 1);
    assert.ok(parks.some((p) => p.kind === "woodlot"));
    assert.ok(city.lots.every((l) => Math.hypot(l.gx, l.gz) < edge * 1.33));
    assert.deepEqual(city.map(0, edge + 34), [0, edge + 34]);
  }
});

test("zoning reserves unique lots, industrial sites face their supply and tours survive growth", () => {
  for (const blocks of [1, 4, 7, 13]) {
    const city = urbanPlan(c, region("Plains", true), blocks),
      limit = city.lots.length;
    for (const count of [6, 15, Math.round(limit * 0.7), limit]) {
      const lots = city.lots.slice(),
        types = Array.from({ length: count }, (_, i) => i % 15);
      const first = lots.slice(0, Math.min(15, count));
      zoneLots(lots, types, {
        ore: { x: 0, z: -city.edge },
        farm: { x: -city.edge, z: 6 },
      });
      assert.equal(lots.length, count);
      assert.equal(new Set(lots).size, count);
      assert.deepEqual(lots.slice(0, first.length), first);
      assert(lots.every(Boolean));
      if (count > 100) {
        assert(lots[17].gz < 0);
        assert(lots[19].gx < 0);
      }
    }
  }
});
test("commuters stay on the same mapped streets as the displayed lots", () => {
  const p = urbanPlan(c, region("Highlands", true), 5);
  const lots = [0, 1, 3, 6].map((k, i) => ({
    ...layoutLot(p, p.lots[8 + i * 39]),
    k,
  }));
  const [r] = plan(
    lots,
    [
      {
        id: 1,
        member: 0,
        home: 0,
        ward: 0,
        workplace: 0,
        role: 1,
        student: true,
      },
    ],
    false,
  );
  for (const h of [0, 7.5, 10, 15.5, 16.3, 19, 22]) {
    const straight = position(r, h),
      mapped = position({ ...r, map: p.map }, h);
    const [x, z] = p.map(straight.x, straight.z - 0.23);
    assert.ok(Math.hypot(mapped.x - x, mapped.z - z - 0.23) < 1e-8);
  }
});
