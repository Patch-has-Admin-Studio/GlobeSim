import { falls } from "./nature.js";
import * as T from "./vendor/three.module.js";

// The detailed patch is generated on entry and released with the selected region.
export function landscape(root, detail, rand, add) {
  const { tile: t, zone, temp } = detail;
  const alpine = zone === "Highlands",
    coastal = zone === "Coast",
    arid = t.rain < 0.28;
  const ice = temp < 0;
  const curve = (z) => Math.sin(z * 0.079) * 7 + Math.cos(z * 0.21) * 2.1;
  const shore = (x) => Math.sin(x * 0.1) * 6 + Math.sin(x * 0.24) * 2 + 6;
  const phase = (t.p[0] + t.p[2]) * 42;
  function field(x, z) {
    const r =
      Math.sin(x * 0.083 + phase) * Math.cos(z * 0.065) +
      Math.sin((x + z) * 0.17) * 0.38 +
      Math.sin(0.28 * z - x * 0.2) * 0.19 +
      Math.cos(z * 0.62 + x * 0.46) * 0.08;
    const m = alpine ? 7.8 : arid ? 1.8 : 2.3;
    const river = t.river ? Math.abs(x - curve(z)) : 100;
    const beach = coastal ? shore(x) - z : 100;
    const soil =
      (1.7 + r) * m * Math.min(1, river * 0.09, Math.max(0, beach * 0.08));
    const ledge = alpine && t.river ? 6.5 / (1 + Math.exp(1.9 * (z + 9))) : 0;
    const h = Math.min(soil, river * 1.5 - 2.35, beach * 0.46) + ledge;
    return [h, r, river, beach];
  }
  if (t.h <= 0) return;
  root.userData.floor = (x, z) => field(x, z)[0] + 0.3;
  const geom = new T.PlaneGeometry(300, 300, 320, 320);
  geom.rotateX(-Math.PI / 2);
  const v = geom.attributes.position,
    colors = [];
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i),
      z = v.getZ(i);
    const [h, r, river, beach] = field(x, z);
    let color = arid ? 0xc39c5a : t.forest > 0.52 ? 0x476639 : 0x89964c;
    if (alpine && h > 10) color = 0x77756f;
    if (beach < 3 || river < 2.6) color = 0xd8c497;
    if (ice || h > 19) color = 0xe7eff1;
    const tone = new T.Color(color).multiplyScalar(
      0.84 + 0.13 * r + 0.14 * rand(),
    );
    v.setY(i, h + 0.3);
    colors.push(...tone.toArray());
  }
  geom.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  if (alpine && t.river) falls(root, curve);
  root.add(
    new T.Mesh(
      geom,
      new T.MeshStandardMaterial({ vertexColors: true, flatShading: false }),
    ),
  );
  add("box", 0, 0.18, 0, 300, 0.15, 300, ice ? 0x9dc2d2 : 0x218498);
  for (let i = 0; i < 9400; i++) {
    const x = rand() * 165 - 82,
      z = rand() * 165 - 82;
    const [h, r, d, b] = field(x, z);
    if (h < 0.4 || b < 2 || d < 2.2) continue;
    if (rand() < t.forest + 0.08 * r && h < 16) {
      const size = 0.75 + rand() * 1.55;
      add("round", x, h + 0.35, z, 0.11, size * 0.63, 0.11, 0x473529);
      if (alpine || temp < 8)
        add(
          "pine",
          x,
          h + size * 0.77,
          z,
          size * 0.74,
          size * 1.24,
          size * 0.74,
          ice ? 0x627a71 : 0x2a4937,
        );
      else
        add(
          "broad",
          x,
          h + size * 0.63,
          z,
          size * 0.95,
          size,
          size * 0.91,
          rand() > 0.5 ? 0x285431 : 0x436634,
        );
    } else if (rand() < 0.09)
      add("rock", x, h + 0.22, z, 0.72, 0.51, 0.77, arid ? 0x986a4b : 0x797973);
  }
  root.children
    .filter((o) => o.isMesh)
    .forEach((o) => (o.receiveShadow = true));
  root.userData.lift = field(0, 0)[0] * 0.000004;
}
