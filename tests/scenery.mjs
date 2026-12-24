import test from "node:test";
import assert from "node:assert/strict";
import * as T from "../frontend/vendor/three.module.js";
import { city } from "../frontend/city.js";
import { builder, heritage } from "../frontend/architecture.js";
import { monument } from "../frontend/landmarks.js";
import { seasons } from "../frontend/sky.js";
import { works } from "../frontend/recovery.js";

const district = {
  level: 4,
  counts: [38, 5, 7, 4, 9, 3, 6, 5],
  material: "Stone",
  tint: 2,
  roof: "Gabled",
};
const realm = {
  name: "Vale",
  symbol: 2,
  colors: ["#134452", "#e3e5af", "#de6433"],
};
const tile = {
  p: [0.13, 0.63, 0.71],
  h: 270,
  rain: 0.6,
  river: true,
  forest: 0.42,
  ore: 0.34,
};
const settlement = {
  tile: 33886,
  name: "Sereth",
  n: 3900,
  lineage: 130,
  dialect: 4,
  era: 12,
  creed: "Awakening",
  traits: Array(9).fill(0.4),
  damage: 0.29,
  work: [5, 6, 4, 6, 8, 4, 0],
};
const society = { creed: "Awakening", sacred: true, made: Array(6).fill(24) };
const town = {
  incomes: [1, 1, 1, 1],
  vacated: [2, 1, 1, 0, 0, 0, 0, 0],
  added: [1, 2, 0, 0, 0, 0, 0, 0],
  restored: 2,
  catch: 8,
  boats: 2,
  congestion: 0.3,
  extracted: 5,
  logging: 2,
};
const life = { town, residents: [], transit: [] };
const ecosystem = {
  populations: [{ biomass: 0.6 }, {}, { biomass: 0 }, { biomass: 0 }],
};
const detail = {
  zone: "Coast",
  city: { district },
  temp: 13,
  realm,
  isCapital: true,
  rail: true,
  power: 1,
  port: true,
  road: true,
  tile,
  life,
  society,
  ecosystem,
  influences: [{ lineage: 1, dialect: 2, name: "Inari", culture: 0.61 }],
};
function scene(d, c = null) {
  const root = city(d, c, new T.Vector3(0, 1, 0), new T.Quaternion());
  for (const time of [0, 3, 14]) root.userData.run(time, 1, true);
  root.traverse((o) => {
    if (o.instanceMatrix)
      assert.ok(o.instanceMatrix.array.every(Number.isFinite));
    if (o.geometry)
      assert.ok(o.geometry.attributes.position.array.every(Number.isFinite));
  });
  return root.userData;
}

test("capital plaza, flag, jobs, transport and fields follow a working town", () => {
  const view = scene(detail, settlement);
  assert.ok(view.monument.name);
  assert.equal(view.lots.filter((l) => l.seat).length, 1);
  const positions = view.flag.geometry.attributes.position;
  const tip = positions.getZ(18);
  view.run(15, 1, true);
  assert.notEqual(tip, positions.getZ(18));
  assert.ok(view.generator && view.fields > 0);
  assert.ok(view.lots.some((l) => l.ruin));
  assert.ok(view.lots.some((l) => l.influence === "Inari"));
  assert.ok(view.lots.every((l) => !l.influence || (l.k === 0 && !l.historic)));
  assert.equal(view.lots.filter((l) => l.rebuilding).length, town.restored);
  assert.ok(view.lots.every((l) => !l.building || !l.ruin));
  assert.ok(
    view.jobs.some((j) => j.collapse) && view.jobs.some((j) => !j.collapse),
  );
  assert.equal(view.river(0), view.region.stream);
  assert.equal(view.floor(0, 0), 0);
  assert.equal(view.floor(view.sites.fish.x, view.sites.fish.z), 0);
});

test("each metropolitan tradition has distinct low-rise and tower silhouettes", () => {
  for (const lineage of [1, 65, 129]) {
    const p = heritage({ ...settlement, lineage }, detail);
    for (const tall of [false, true]) {
      const profiles = new Set();
      for (let i = 0; i < 5; i++) {
        const parts = [],
          lot = { x: 14, z: 4, k: 0 };
        let call = 0;
        const rand = () => (++call === 4 ? (i + 0.1) / 5 : tall ? 0.15 : 0.75);
        builder(
          (shape, ...args) => parts.push([shape, ...args.slice(0, 6)]),
          p,
        )(lot, 2, 0.27, rand);
        assert.equal(Number.isInteger(lot.tower), tall);
        profiles.add(JSON.stringify(parts));
      }
      assert.ok(profiles.size >= 4);
    }
  }
});

test("archived clans do not require a nation, power, or socioeconomic data", () => {
  const view = scene(
    {
      zone: "Coast",
      temp: 4,
      tile,
      city: {
        district: { ...district, level: 0, counts: [7, 0, 0, 1, 1, 0, 0, 0] },
      },
    },
    { ...settlement, n: 64, era: 0, work: [] },
  );
  assert.equal(view.region.camp, true);
  assert.equal(view.flag, undefined);
  assert.equal(view.generator, undefined);
  assert.equal(view.jobs.length, 0);
  assert.ok(view.lots.every((l) => Math.abs(l.x - view.river(l.z)) > 2));
});

test("all national symbols build distinct monuments, creeds choose sacred roof forms", () => {
  const shapes = new Set();
  const p = heritage(settlement, detail);
  for (let symbol = 0; symbol < 6; symbol++) {
    const root = { userData: {} },
      pieces = [];
    monument(
      root,
      6,
      -6,
      (kind, ...part) => {
        assert.ok(part.slice(0, 6).every(Number.isFinite));
        pieces.push([kind, ...part.slice(0, 6)]);
      },
      p,
      { ...realm, symbol },
    );
    assert.ok(root.userData.monument.name);
    shapes.add(JSON.stringify(pieces));
  }
  assert.equal(shapes.size, 6);
  const faiths = new Set(
    ["A", "B", "C", "D"].map(
      (creed) => heritage(settlement, { ...detail, society: { creed } }).faith,
    ),
  );
  assert.equal(faiths.size, 4);
});

test("seasonal snow and autumn foliage switch hemispheres", () => {
  const read = (lat, time) => {
    const root = { userData: { effects: [] } };
    seasons(root, { tile: { p: [0, lat, 0] }, temp: 0 });
    root.userData.effects[0](time);
    return root.userData.season.value;
  };
  const summer = Math.PI / 0.094;
  assert.equal(read(0.71, summer).x, 0);
  assert.ok(read(-0.71, summer).x > 0.95);
  assert.ok(read(0.71, summer * 2).y > 0.98);
  assert.equal(read(-0.71, summer * 2).y, 0);
});

test("abandoned sites retain a dry archaeological terrace, no residents or industries", () => {
  const ruins = scene({ tile, zone: "Plains", ruin: settlement, temp: 9 });
  assert.equal(ruins.remains.name, settlement.name);
  assert.equal(ruins.remains.y, ruins.floor(0, 0));
  assert.ok(Math.abs(ruins.river(0)) > 6);
  assert.equal(ruins.lots, undefined);
  assert.deepEqual(ruins.sites, {});
  const falls = scene({
    tile: { ...tile, h: 2400 },
    zone: "Highlands",
    temp: 2,
  });
  assert.ok(falls.cascade);
  assert.ok(
    falls.floor(falls.river(-12), -12) > falls.floor(falls.river(0), 0) + 6,
  );
});

test("construction and demolition animate once, leave unrelated instance transforms unchanged", () => {
  const root = { userData: { effects: [] } };
  const jobs = works(root),
    g = new T.BoxGeometry(),
    mat = new T.MeshStandardMaterial();
  const mesh = new T.InstancedMesh(g, mat, 3),
    base = new T.Matrix4().makeTranslation(2, 1, 2),
    rows = [];
  for (let i = 0; i < 3; i++) {
    mesh.setMatrixAt(i, base);
    jobs.begin({ x: 2, z: 2, height: 2, building: i === 0 }, i === 1);
    rows.push([base, 0xffffff, jobs.current()]);
    jobs.end();
  }
  jobs.attach(mesh, rows);
  function heights(t) {
    root.userData.effects[0](t);
    return [0, 1, 2].map((i) => mesh.instanceMatrix.array[16 * i + 13]);
  }
  const a = heights(10),
    b = heights(12),
    c = heights(25);
  assert.ok(a[0] < b[0] && b[0] < c[0] && c[0] === 1);
  assert.ok(a[1] > b[1] && b[1] > c[1] && c[1] < 0.25);
  assert.equal(c[2], 1);
  assert.deepEqual(c, heights(100));
  mesh.dispose();
  g.dispose();
  mat.dispose();
});
