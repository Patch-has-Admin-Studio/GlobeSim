import { stream, ledge } from "./nature.js";
import { excavation } from "./recovery.js";
import { surfaceTexture } from "./sky.js";
import * as T from "./vendor/three.module.js";

// Keep samples dense around the camera and the waterfall. The last few rings
// cover the surrounding hills with longer triangles.
export function landscape(root, detail, rand, add) {
  const { tile: t, zone, temp, ruin } = detail;
  if (t.h <= 0) return;
  const alpine = zone === "Highlands",
    coast = zone === "Coast",
    dry = t.rain < 0.28;
  const {
    mobile,
    region: { shore },
    season,
  } = root.userData;
  const curve = (z) =>
    Math.sin(z * 0.079) * 7 +
    Math.cos(z * 0.21) * 2.1 -
    (ruin ? 13 * Math.exp(-z * z * 0.002) : 0);
  root.userData.river = t.river ? curve : () => -Infinity;
  const phase = (t.p[0] + t.p[2]) * 42;
  const terrace = ruin ? (alpine ? 3.7 : 1.29) : 0;
  function field(x, z) {
    const broad = Math.sin(x * 0.083 + phase) * Math.cos(z * 0.065);
    const ridge =
      Math.sin((x + z) * 0.17) * 0.38 +
      Math.sin(0.28 * z - x * 0.2) * 0.19 +
      Math.cos(z * 0.62 + x * 0.46) * 0.08;
    const r = broad + ridge;
    const river = Math.abs(x - root.userData.river(z));
    const beach = shore(x) - z;
    const upland = alpine ? 7.8 : dry ? 1.8 : 2.3;
    const soil = (1.73 + r) * upland * Math.min(1, Math.max(0, beach * 0.095));
    // Riverbed, narrow gravel bar, alluvial terrace and rising valley walls.
    const valley =
      (alpine ? 1.53 : 0.84) * Math.pow(Math.max(0, river - 1.77), 1.27);
    let y = Math.min(soil, valley, beach * 0.46, river * 1.65 - 2.77);
    if (alpine && t.river) y += ledge(z);
    if (ruin)
      y = T.MathUtils.lerp(
        terrace,
        y,
        T.MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(z)), 5.5, 9),
      );
    return [y + 0.3, r, river, beach];
  }
  root.userData.floor = (x, z) => field(x, z)[0];
  // Choose surviving walls before drawing any terrain samples. A phone
  // and a desktop then see the same remains despite their different meshes.
  if (ruin) excavation(root, detail, add, rand, terrace + 0.3);
  const count = mobile ? 152 : 248;
  const g = new T.PlaneGeometry(2, 2, count, count).rotateX(-Math.PI / 2);
  const v = g.attributes.position,
    colors = new Float32Array(v.count * 3);
  const grass = new T.Color(
    dry ? 0xc39c5a : t.forest > 0.52 ? 0x476639 : 0x89964c,
  );
  const scrub = new T.Color(dry ? 0xb18152 : 0x566838),
    stone = new T.Color(0x81796e);
  const silt = new T.Color(0xc5ae7d),
    tone = new T.Color();
  const coord = (k) => k * (mobile ? 51 + 99 * k * k : 57 + 93 * k * k);
  for (let i = 0; i < v.count; i++) {
    const x = coord(v.getX(i)),
      z = coord(v.getZ(i));
    const [h, r, river, beach] = field(x, z);
    v.setXYZ(i, x, h, z);
    tone.copy(grass).lerp(scrub, T.MathUtils.smoothstep(r, -0.7, 0.94));
    if (alpine) tone.lerp(stone, T.MathUtils.smoothstep(h + r, 7, 14));
    const bank = 1 - T.MathUtils.smoothstep(Math.min(beach, river), 1.9, 3.88);
    tone
      .lerp(silt, bank)
      .multiplyScalar(0.92 + 0.092 * r + 0.12 * rand())
      .toArray(colors, i * 3);
  }
  g.computeVertexNormals();
  for (let i = 0; i < v.count; i++) {
    const slope =
      1 - T.MathUtils.smoothstep(g.attributes.normal.getY(i), 0.48, 0.88);
    const strata = Math.sin(v.getY(i) * 3.81 + Math.cos(v.getX(i) * 0.33));
    tone
      .fromArray(colors, i * 3)
      .lerp(stone, 0.9 * slope)
      .multiplyScalar(1 + slope * (strata * 0.147 - 0.102))
      .toArray(colors, i * 3);
  }
  g.setAttribute("color", new T.BufferAttribute(colors, 3));
  const mat = new T.MeshStandardMaterial({ vertexColors: true });
  surfaceTexture(mat, season, -1);
  const ground = new T.Mesh(g, mat);
  ground.receiveShadow = true;
  root.add(ground);
  if (t.river) stream(root, curve, 150, shore, false, alpine);
  if (coast)
    add("box", 0, 0.165, 0, 300, 0.22, 300, temp < -3 ? 0x96c1d2 : 0x218498);
  if (alpine && t.river) {
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 19; j++) {
        const z = -8.85 + Math.sin(j * 0.62) * 0.49;
        const x = curve(z) + sign * (3.33 + j * 1.42);
        const top = field(x, -11.15)[0],
          bottom = field(x, -6.93)[0] - 0.77;
        if (top < bottom + 1) continue;
        const layers = 3 + Math.floor(rand() * 3);
        const h = (top - bottom) / layers;
        for (let k = 0; k < layers; k++)
          add(
            "rock",
            x + rand() * 0.75 - 0.38,
            bottom + h * (k + 0.5),
            z + 0.9 * rand(),
            2.15 + rand() * 1.38,
            h * 1.92,
            2.4 + rand() * 1.81,
            k % 2 ? 0x897e6f : 0x6d6760,
            2.58 * rand(),
            rand() * 0.24 - 0.12,
          );
      }
    }
  }
  for (let i = 0; i < (mobile ? 4100 : 9400); i++) {
    const x = rand() * 165 - 82,
      z = rand() * 165 - 82;
    const [h, r, d, b] = field(x, z);
    if (
      h < 0.48 ||
      b < 2 ||
      d < (alpine ? 3.11 : 2.18) ||
      (ruin && Math.max(Math.abs(x), Math.abs(z)) < 5.9)
    )
      continue;
    const near = Math.hypot(x, z) < (mobile ? 17 : 29);
    const slope = Math.abs(field(x + 0.6, z + 0.39)[0] - h);
    if (slope > 0.87 || h > 17) {
      if (rand() < 0.29)
        add("rock", x, h - 0.18, z, 1.19, 0.94, 1.26, 0x776b60, rand() * 6.28);
      continue;
    }
    if (rand() < t.forest + 0.13 * r) {
      const size = 0.89 + rand() * 1.87,
        pine = alpine || temp < 8;
      add("box", x, h + size * 0.12, z, 0.11, size * 0.85, 0.11, 0x473529);
      add(
        near ? (pine ? "pine" : "broad") : pine ? "tree" : "crown",
        x,
        h + size * 0.68,
        z,
        size * (pine ? 0.76 : 0.96),
        size * (pine ? 1.24 : 0.89),
        size * 0.83,
        pine ? 0x2b4c37 : rand() > 0.5 ? 0x285431 : 0x436634,
        rand() * 6.28,
      );
    } else if (rand() < 0.12) {
      add("rock", x, h + 0.1, z, 0.74, 0.51, 0.77, dry ? 0x986a4b : 0x797973);
    }
  }
}
