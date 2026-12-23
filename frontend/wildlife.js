import * as T from "./vendor/three.module.js";

// Density and body shape follow the food web of the selected region.
export function wildlife(root, detail, c, extent, motion, add, box, mat) {
  const web = detail.ecosystem?.populations;
  if (!web) return;
  const marine = ["Coast", "Ocean"].includes(detail.zone);
  const camp = detail.city?.district.level === 0;
  const x0 = c?.n ? (camp ? 0 : extent - 2) : 0;
  const z0 = marine
    ? c?.n
      ? camp
        ? 14
        : extent + 33
      : detail.zone === "Ocean"
        ? 1
        : 15
    : c?.n
      ? camp
        ? -7.3
        : extent + 4
      : 0;
  root.userData.wild = { x: x0, z: z0 };
  for (const k of [2, 3]) {
    const s = web[k],
      hunter = k === 3;
    const count = Math.ceil(s.biomass * (hunter ? 8 : 22));
    if (!count) continue;
    const color = marine
      ? hunter
        ? 0x627e91
        : 0x97d1c8
      : hunter
        ? 0x564842
        : s.niche > 0.53
          ? 0xb48853
          : 0xb6a486;
    const size = (hunter ? 1.2 : 0.88) * (0.8 + s.niche * 0.43);
    const pieces = marine
      ? [
          [0, 0.06, 0, 0.26, 0.17, 0.79],
          [0, 0.07, -0.46, 0.35, 0.09, 0.17],
          [0, 0.15, 0.12, 0.07, 0.13, 0.22],
        ]
      : [
          [0, 0.34, 0, 0.23, 0.24, 0.55],
          [0, 0.5, 0.32, 0.17, 0.21, 0.25],
          [-0.082, 0.17, 0.19, 0.067, 0.34, 0.066],
          [0.082, 0.17, 0.19, 0.067, 0.34, 0.066],
          [-0.082, 0.17, -0.19, 0.067, 0.34, 0.066],
          [0.082, 0.17, -0.19, 0.067, 0.34, 0.066],
        ];
    for (const [j, [dx, dy, dz, w, h, d]] of pieces.entries()) {
      add(
        motion,
        marine && j === 0 ? new T.SphereGeometry(0.5, 8, 6) : box(),
        mat(j >= 2 && !marine ? 0x4a382c : color),
        count,
        (o, i, time) => {
          const a = i * 3.7 + time * (hunter ? 0.35 : 0.22);
          const x = x0 + Math.sin(a) * 3.7,
            z = z0 + (hunter ? 1.65 : 0) + Math.cos(a) * 1.04 + i * 0.08;
          const y = marine ? 0.14 : (root.userData.floor?.(x, z) ?? 0.08);
          const yaw = Math.atan2(Math.cos(a) * 3.7, -Math.sin(a));
          o.position.set(
            x + size * (dx * Math.cos(yaw) + dz * Math.sin(yaw)),
            y + dy * size,
            z + size * (dz * Math.cos(yaw) - dx * Math.sin(yaw)),
          );
          o.rotation.set(
            !marine && j >= 2
              ? Math.sin(time * 6 + (j % 2) * Math.PI + i) * 0.45
              : 0,
            yaw,
            0,
            "YXZ",
          );
          o.scale.set(w * size, h * size, d * size);
        },
      );
    }
  }
}
