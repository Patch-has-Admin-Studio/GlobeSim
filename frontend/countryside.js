import * as T from "./vendor/three.module.js";
import { reserved } from "./industry.js";
import { stream } from "./nature.js";
import { surfaceTexture } from "./sky.js";

const smooth = T.MathUtils.smoothstep;

// A shared, curving parcel boundary leaves room for hedges and tracks without
// laying a grid texture across the entire landscape.
function cropland(root, extent, river, rand, add, mobile) {
  const { shore } = root.userData.region;
  const { sites } = root.userData;
  const vertices = [],
    colors = [];
  const corner = (i, j) => [
    i * 21 + 3.6 * Math.sin(j * 1.9 + i * 0.41),
    j * 15 + 2.5 * Math.cos(i * 1.71 - j * 0.7),
  ];
  let fields = 0;
  for (let i = -11; i < 11; i++)
    for (let j = -15; j < 15; j++) {
      const x = i * 21 + 10.5,
        z = j * 15 + 7.5;
      const dist = Math.max(Math.abs(x), Math.abs(z)) - extent;
      if (
        dist < 18 ||
        dist > 41 ||
        Math.abs(x - river(z)) < 22 ||
        z > Math.min(shore(x - 10), shore(x), shore(x + 10)) - 16 ||
        reserved(sites, x, z, 16) ||
        rand() > 0.85
      )
        continue;
      fields++;
      const c = [
        corner(i, j),
        corner(i + 1, j),
        corner(i + 1, j + 1),
        corner(i, j + 1),
      ];
      if (rand() < 0.42) c.push(c.shift());
      const color = new T.Color(
        [0x829544, 0xb4994c, 0x658647, 0xb8a662, 0x798a3a][
          Math.floor(rand() * 5)
        ],
      );
      const point = (u, v, h) => {
        const axis = (k) =>
          (1 - v) * (c[0][k] * (1 - u) + c[1][k] * u) +
          v * (c[3][k] * (1 - u) + c[2][k] * u);
        return [axis(0), h, axis(1)];
      };
      function strip(u, v, h, tone) {
        const a = point(u, 0.035, h),
          b = point(u, 0.965, h),
          c = point(v, 0.965, h),
          d = point(v, 0.035, h);
        for (const p of [a, b, c, c, d, a]) {
          vertices.push(...p);
          colors.push(tone.r, tone.g, tone.b);
        }
      }
      const n = mobile ? 9 : 16;
      const furrow = color.clone().multiplyScalar(0.69);
      let last = 0.025;
      for (let k = 1; k < n; k++) {
        const a = (k - 0.15) / n,
          b = (k + 0.15) / n;
        strip(last, a, 0.095, color);
        strip(a, b, 0.095, furrow);
        last = b;
      }
      strip(last, 0.975, 0.095, color);
      if (rand() < 0.48) {
        for (let k = 0; k <= 8; k++) {
          const [a, , b] = point(k / 8, 0.018, 0);
          if (!root.userData.onRoad(a, b))
            add("rock", a, 0.28, b, 1.5 + rand(), 0.8 + rand(), 1.3, 0x466639);
        }
      }
    }
  root.userData.fields = fields;
  if (!fields) return;
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({ vertexColors: true });
  surfaceTexture(mat, root.userData.season, 0.45);
  const field = new T.Mesh(g, mat);
  field.receiveShadow = true;
  root.add(field);
}

export function countryside(root, c, d, extent, add, rand, mobile) {
  const { tile: t, zone, temp } = d;
  const { camp, shore } = root.userData.region;
  const alpine = zone === "Highlands",
    dry = t.rain < 0.28;
  const river = (root.userData.river = t.river
    ? (z) =>
        -(camp ? 11 : extent + 7) +
        Math.sin(z * 0.061) * 2.6 +
        Math.sin(z * 0.22) * 0.63
    : () => -Infinity);
  const phase = c.tile * 0.043;
  const radius = camp ? 10 : extent;
  const farm =
    !camp && d.city.district.counts[4] > 0 && (t.river || t.rain > 0.2);
  const flat = farm ? 61 : 24;
  const relief = (x, z) =>
    Math.sin(x * 0.071 + phase) * Math.cos(z * 0.082) +
    Math.sin(z * 0.124 - x * 0.048) * 0.47 +
    Math.cos(z * 0.36 + x * 0.16) * 0.14;
  function floor(x, z) {
    const dist = Math.max(Math.abs(x), Math.abs(z)) - radius;
    if (dist <= flat) return 0;
    const valley = Math.min(Math.abs(x - river(z)), shore(x) - z);
    const rise = smooth(dist, flat, flat + 33) * smooth(valley, 7, 27);
    const r = relief(x, z);
    return (
      rise *
      (alpine
        ? 5 + Math.pow(1.56 + r, 2) * 2.6
        : (1.7 + r) * (dry ? 1.36 : 2.55))
    );
  }
  root.userData.floor = floor;
  const roads = approachPaths(d.exits ?? [], extent, root.userData);
  root.userData.approaches = roads;
  const clear = new Set();
  for (const route of roads)
    for (const [x, , z] of route.points) {
      const i = Math.round(x / 2),
        j = Math.round(z / 2);
      for (let u = i - 1; u <= i + 1; u++)
        for (let v = j - 1; v <= j + 1; v++) clear.add(u * 512 + v);
    }
  root.userData.onRoad = (x, z) =>
    clear.has(Math.round(x / 2) * 512 + Math.round(z / 2));
  const count = mobile ? 94 : 142;
  const geom = new T.PlaneGeometry(464, 464, count, count).rotateX(
    -Math.PI / 2,
  );
  const v = geom.attributes.position;
  const colors = new Float32Array(v.count * 3);
  const ground = new T.Color(
    dry ? 0xba985e : t.forest > 0.58 ? 0x52693b : 0x818549,
  );
  const sand = new T.Color(0xc6ac75),
    stone = new T.Color(0x777266),
    tone = new T.Color();
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i),
      z = v.getZ(i),
      h = floor(x, z);
    v.setY(i, h);
    const r = relief(x, z),
      coast = shore(x) - z;
    tone
      .copy(ground)
      .lerp(stone, smooth(h, 7, 17))
      .lerp(sand, 1 - smooth(coast, 1, 10));
    tone.multiplyScalar(0.95 + 0.14 * r + rand() * 0.1).toArray(colors, i * 3);
  }
  geom.setAttribute("color", new T.BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({ vertexColors: true });
  surfaceTexture(mat, root.userData.season, -1);
  const floorMesh = new T.Mesh(geom, mat);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);
  if (t.river) stream(root, river, 232, shore, true, false);
  if (farm) cropland(root, extent, river, rand, add, mobile);

  // Reserve the industrial yards, harbor and floodplain. Fine foliage near
  // houses gives way to lightweight silhouettes on distant hills.
  const conifer = alpine || temp < 9;
  const countTrees = Math.round((mobile ? 3200 : 9400) * (t.forest + 0.06));
  for (let i = 0; i < countTrees; i++) {
    const x = rand() * 454 - 227,
      z = rand() * 454 - 227;
    const dist = Math.max(Math.abs(x), Math.abs(z)) - radius;
    const bank = Math.abs(x - river(z));
    if (
      dist < (camp ? 15 : 7) ||
      z > shore(x) - 2 ||
      bank < 2.7 ||
      root.userData.onRoad(x, z) ||
      reserved(root.userData.sites, x, z, 2)
    )
      continue;
    if (farm && dist < 57 && bank > 6) continue;
    const h = floor(x, z),
      cluster = relief(x + 71, z - 18);
    if (h > 17 || cluster < -0.87) continue;
    const size = 0.85 + rand() * 2.24 + cluster * 0.45;
    const tint = rand() > 0.48 ? 0x244a37 : 0x496739;
    const close = Math.hypot(x, z) < 50;
    add("box", x, h + size * 0.15, z, 0.12, size * 0.84, 0.12, 0x59412c);
    add(
      close ? (conifer ? "pine" : "broad") : conifer ? "tree" : "crown",
      x,
      h + size * 0.69,
      z,
      size * 0.79,
      size,
      size * 0.79,
      tint,
      rand() * 6,
    );
  }
}

// Join the town's street ends and north/south station tracks to the
// departure bearings of its regional links. Keep the track outside the
// developed blocks when it turns, and use the quay as a coastal boundary.
export function approachPaths(exits, extent, { region, floor, river }) {
  if (region.camp) return [];
  const paths = [];
  for (const exit of exits) {
    let { x, z } = exit;
    if (region.shore(0) < Infinity && z > 0.4) {
      x = Math.sign(x) || 1;
      z = 0.36;
    }
    const endX = x * 226,
      endZ = Math.min(z * 226, region.shore(endX) - 6);
    for (const rail of exit.rail ? [false, true] : [false]) {
      const vertical = rail || Math.abs(z) > Math.abs(x);
      const sign = Math.sign(vertical ? z : x) || 1;
      const limit = extent - 6;
      const offset = rail
        ? (Math.sign(x) || 1) * 1.14
        : !vertical && x < 0 && Number.isFinite(river(0))
          ? 0
          : Math.max(
              -limit,
              Math.min(
                limit,
                Math.round(((vertical ? x : z) * extent) / 12) * 12,
              ),
            );
      const sx = vertical ? offset : sign * extent,
        sz = vertical ? sign * extent : offset;
      const n = Math.ceil(
        (Math.abs(endX - sx) + Math.abs(endZ - sz) + 45) / 2.6,
      );
      const points = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          ease = t * t * (3 - 2 * t),
          bend = 8 * Math.sin(t * Math.PI) ** 2 * Math.sin(t * 5 + exit.other);
        const lateral =
          rail && Math.abs(endZ) < extent + 12
            ? Math.sin((t * Math.PI) / 2)
            : ease;
        const cross =
          (vertical ? sx : sz) * (1 - lateral) +
          (vertical ? endX : endZ) * lateral +
          bend;
        // For E/W rail departures stay beyond the last block until
        // the junction has cleared the corner of the city.
        const turn = rail && Math.abs(endZ) < extent + 12;
        const along = turn
          ? sign * (extent + 14 * Math.sin(Math.PI * t)) +
            (endZ - sz) * Math.max(0, Math.min(1, (t - 0.6) / 0.4)) ** 2
          : (vertical ? sz : sx) * (1 - t) + (vertical ? endZ : endX) * t;
        const a = vertical ? cross : along,
          b = Math.min(vertical ? along : cross, region.shore(a) - 5);
        const crossing = Math.abs(a - river(b)) < 3.3;
        const height = floor(a, b);
        const y =
          height +
          (height > 0 ? 0.16 + Math.min(0.65, height * 0.038) : 0.09) +
          (crossing && (exit.bridge || rail) ? 0.25 : 0);
        points.push([a, y, b, crossing]);
      }
      paths.push({ ...exit, rail, points });
    }
  }
  return paths;
}

export function approachMeshes(routes, modern, box) {
  for (const { points, rail, road, bridge } of routes) {
    const paved = modern && road;
    const width = rail ? 0.72 : paved ? 1.62 : road ? 1.35 : 0.74;
    for (let i = 1; i < points.length; i++) {
      const [ax, ay, az, u] = points[i - 1],
        [bx, by, bz, v] = points[i];
      const span = Math.hypot(bx - ax, bz - az);
      if (span < 0.01) continue;
      const deck = (bridge || rail) && (u || v);
      const length = Math.hypot(span, by - ay);
      const angle = Math.atan2(az - bz, bx - ax),
        roll = Math.atan2(by - ay, span);
      const strip = (d, h, y, tint, off = 0, run = length + 0.15) =>
        box(
          (ax + bx) / 2 + Math.sin(angle) * off,
          (ay + by) / 2 + y,
          (az + bz) / 2 + Math.cos(angle) * off,
          run,
          h,
          d,
          tint,
          angle,
          roll,
        );
      strip(width + 0.38, 0.18, -0.075, deck ? 0x686660 : 0x837458);
      strip(width, 0.08, 0.066, rail ? 0x594d41 : paved ? 0x494c50 : 0xbea377);
      if (rail) {
        strip(0.65, 0.06, 0.125, 0x372e29, 0, 0.15);
        for (const side of [-1, 1])
          strip(0.065, 0.08, 0.17, 0xc2c5be, 0.16 * side);
      } else if (paved && i % 2)
        strip(0.045, 0.022, 0.116, 0xffe6a3, 0, length * 0.76);
      if (deck)
        for (const side of [-1, 1])
          strip(0.09, 0.31, 0.18, 0xbeb3a1, side * (width / 2 + 0.09));
    }
  }
}
