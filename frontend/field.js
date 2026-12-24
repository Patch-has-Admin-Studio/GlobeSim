import * as T from "./vendor/three.module.js";

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const tones = [0x36b9f3, 0xff6449],
  shades = [0x225878, 0x993e33];
const Z = [-17, 0, 17];
export const frontX = (share) => (share - 0.5) * 76;
export function branch(ground, cmd) {
  if (ground === "Strait") return cmd.navy ? "Fleet" : "Shore guard";
  return cmd.armor && ["Open land", "Road", "River crossing"].includes(ground)
    ? "Armor"
    : "Infantry";
}
// Shift a formation off the river only while it overlaps the water.
export function bankX(x, z, sign, crossing) {
  if (!crossing || Math.abs(z) < 3.1) return x;
  const mid = 7 * Math.sin(0.12 * z);
  if (Math.abs(x - mid) >= 3.05) return x;
  return mid - sign * 3.05;
}
export function fieldView(renderer, initial, onSelect) {
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 500);
  scene.background = new T.Color(0x9bb8ad);
  const sun = new T.DirectionalLight(0xffebca, 2.25);
  sun.position.set(-30, 52, 24);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -68,
    right: 68,
    top: 62,
    bottom: -62,
    near: 0.1,
    far: 166,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.normalBias = 0.035;
  sun.shadow.bias = -0.0004;
  scene.add(new T.HemisphereLight(0xdfefff, 0xc5b59d, 1.65), sun);
  const mat = new T.MeshStandardMaterial({
    roughness: 0.88,
    flatShading: true,
  });
  const cube = new T.BoxGeometry(),
    cone = new T.ConeGeometry(0.58, 1, 7),
    rock = new T.DodecahedronGeometry(0.56, 0);
  const scratch = new T.Object3D(),
    color = new T.Color();
  function batch(shape, max, shadows = true) {
    const mesh = new T.InstancedMesh(shape, mat, max);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    mesh.count = 0;
    return mesh;
  }
  const land = batch(cube, 2400),
    crowns = batch(cone, 2100),
    boulders = batch(rock, 800);
  const models = batch(cube, 6000),
    fx = batch(rock, 300, false);
  function piece(pool, c, x, y, z, w, h, d, angle = 0, tilt = 0) {
    if (pool.count >= pool.instanceMatrix.count) return;
    scratch.position.set(x, y, z);
    scratch.scale.set(w, h, d);
    scratch.rotation.set(0, angle, tilt);
    scratch.updateMatrix();
    pool.setMatrixAt(pool.count, scratch.matrix);
    pool.setColorAt(pool.count++, color.set(c));
  }
  let seed = initial.started + initial.sides[0] * 57 + initial.sides[1];
  const rnd = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  let w = initial,
    terrain = w.theater.terrain;
  const sea = terrain[0] === "Strait",
    river = terrain[1] === "River crossing";
  const shore = (x) =>
    -10 + Math.sin(0.13 * x) * 1.2 + Math.cos(0.32 * x) * 0.52;
  const stream = (z) => 7 * Math.sin(0.12 * z);
  function height(x, z) {
    if (sea && z < shore(x)) return -0.4;
    if (river && Math.abs(x - stream(z)) < 1.8) return -0.35;
    const edge = Math.max(0, Math.abs(z) - 23);
    const ridge = terrain[2] === "Mountain pass" ? 1 : 0.32;
    const pass =
      terrain[1] === "Mountain pass"
        ? Math.max(
            0,
            Math.min(Math.abs(z), Math.abs(z - 17), Math.abs(z + 17)) - 4.7,
          ) *
          (0.61 +
            0.22 * Math.sin(0.33 * x + 0.07 * z) +
            0.22 * Math.cos(0.81 * x - 0.69 * z))
        : 0;
    return (
      pass +
      0.18 * Math.cos(x * 0.22) * Math.sin(z * 0.18) +
      0.18 +
      Math.min(10, edge * 0.55) *
        (0.65 + 0.35 * Math.sin(0.32 * x + 0.1 * z)) *
        (z > 0 ? ridge : 0.65)
    );
  }
  // Low-relief faceted mesh, with water at a fixed elevation.
  const pos = [],
    colors = [];
  function vertex(x, z) {
    return [x, height(x, z), z];
  }
  function triangle(a, b, c) {
    pos.push(...a, ...b, ...c);
    const y = (a[1] + b[1] + c[1]) / 3;
    const beach = sea && a[2] < shore(a[0]) + 1.5;
    color
      .set(
        y > 6
          ? 0xc7cecb
          : y > 4
            ? 0x89877b
            : y > 2
              ? 0x7d855f
              : beach
                ? 0xd9b37c
                : 0x7e9c53,
      )
      .multiplyScalar(
        0.91 + rnd() * 0.13 + 0.085 * Math.sin(a[0] * 0.23 + a[2] * 0.14),
      );
    for (let k = 0; k < 3; k++) colors.push(color.r, color.g, color.b);
  }
  for (let x = -108; x < 108; x += 1.5)
    for (let z = -90; z < 90; z += 1.5) {
      const a = vertex(x, z),
        b = vertex(x, z + 1.5),
        c = vertex(x + 1.5, z),
        d = vertex(x + 1.5, z + 1.5);
      triangle(a, b, c);
      triangle(c, b, d);
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const ground = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({ vertexColors: true, flatShading: true }),
  );
  ground.receiveShadow = true;
  scene.add(ground);
  if (river || sea) piece(land, 0x25798b, 0, -0.32, 0, 216, 0.52, 180);
  for (let i = 0; i < 2900; i++) {
    const x = rnd() * 156 - 78,
      z = rnd() * 104 - 52,
      y = height(x, z);
    const near = Math.min(...Z.map((k) => Math.abs(k - z)));
    if (y < 0) {
      if (rnd() < 0.33)
        piece(land, 0x64b2b9, x, -0.045, z, 0.4 + rnd() * 1.4, 0.025, 0.07);
      continue;
    }
    if (
      (sea && z < -4) ||
      (Math.abs(x) > 36 && Math.abs(x) < 52 && Math.abs(z) < 9) ||
      near < 4.2
    )
      continue;
    const type = terrain[z < -8 ? 0 : z > 8 ? 2 : 1];
    if (rnd() < (type === "Woodland" ? 0.62 : 0.17)) {
      const h = 1.1 + rnd() * 2.45;
      piece(land, 0x735038, x, y + h * 0.22, z, 0.21, h * 0.6, 0.21);
      piece(
        crowns,
        rnd() < 0.5 ? 0x285c45 : 0x487244,
        x,
        y + h * 0.64,
        z,
        h * 0.56,
        h,
        h * 0.56,
      );
      if (rnd() < 0.5)
        piece(
          crowns,
          0x4d8153,
          x,
          y + h * 0.96,
          z,
          h * 0.44,
          h * 0.78,
          h * 0.44,
        );
    } else if (y > 1 || rnd() < 0.055) {
      const size = (type === "Mountain pass" ? 3 : 1.3) * rnd() + 0.35;
      piece(boulders, 0x928977, x, y, z, size * 1.4, size, size, 0.6 * x);
    }
  }
  for (let x = -82; x < 82; x++) {
    piece(land, 0xae8c57, x, 0.31, 0, 1.1, 0.08, 3.2);
    if (river && Math.abs(x) < 5) {
      piece(land, 0x825539, x, 0.42, 0, 0.96, 0.15, 4.5);
      for (const sign of [-1, 1])
        piece(land, 0x67412c, x, 0.65, sign * 2.15, 1, 0.4, 0.24);
    }
  }
  for (let k = 0; k < 2; k++) {
    const x = k ? 44 : -44;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const tower = i * j !== 0;
        piece(
          land,
          0xc6ad85,
          x + 3 * i,
          tower ? 1.7 : 1.2,
          j * 3,
          tower ? 2.4 : 3.1,
          tower ? 3.5 : 2.4,
          tower ? 2.4 : 3.1,
        );
        if (tower)
          piece(crowns, shades[k], x + 3 * i, 4.28, j * 3, 3.4, 1.9, 3.4);
      }
    piece(land, 0x453d36, x, 3.7, 0, 0.19, 6, 0.19);
    piece(land, tones[k], x + 1.1, 6.1, 0, 2.4, 1.45, 0.15);
    for (let j = 0; j < 6; j++) {
      const px = x + (k ? 1 : -1) * (6 + rnd() * 7),
        pz = j * 2.9 - 7;
      piece(land, 0xe0c498, px, 1, pz, 2.8, 2, 2.3);
      piece(crowns, 0x9f5033, px, 2.6, pz, 4, 1.6, 3.6);
    }
  }
  const wrap = document.createElement("div");
  wrap.id = "units";
  document.body.append(wrap);
  const labels = Array.from({ length: 6 }, (_, i) => {
    const b = document.createElement("button");
    b.className = "counter side" + (i % 2);
    b.style.whiteSpace = "nowrap";
    b.onclick = () => onSelect(i >> 1, i % 2);
    wrap.append(b);
    return b;
  });
  const aim = new T.Vector3(),
    center = new T.Vector3(),
    v = new T.Vector3();
  let zoom = 1,
    scale = 1,
    track = -1,
    last = 0;
  let positions = w.fronts.map(frontX);
  const counters = labels.map(() => ({ x: 0, half: 0 }));

  function soldier(x, y, z, k, sign, branchName, n, t) {
    const g = w.line?.gear[k],
      tier = g
        ? (n * 0.61803398875 + 0.17) % 1 < g.issue
          ? g.tier
          : g.old
        : w.theater.commands[k].armor
          ? 5
          : 4;
    if (branchName === "Armor" && (tier < 5 || n % 3 === 2))
      branchName = "Infantry";
    const paint = tones[k],
      coat = shades[k];
    const part = (col, dx, dy, dz, a, b, c) =>
      piece(models, col, x + dx * sign, y + dy, z + dz, a, b, c);
    if (branchName === "Fleet" && tier >= 5 && w.theater.commands[k].armor) {
      part(0x32424c, 0, 0.28, 0, 5.6, 0.65, 1.28);
      part(coat, 0, 0.74, 0, 5.1, 0.27, 1.41);
      part(0x687c83, -0.36, 1.1, 0, 1.63, 0.69, 1.1);
      part(paint, -0.12, 1.63, 0, 0.85, 0.43, 0.87);
      part(0x29313a, -0.69, 2.02, 0, 0.15, 1.84, 0.15);
      part(0xbfcacb, -0.69, 2.84, 0, 0.92, 0.15, 0.32);
      part(0x919ba2, 1.46, 1.01, 0, 0.77, 0.48, 0.61);
      part(0x272f39, 2.19, 1.13, 0, 1.2, 0.17, 0.2);
      for (const a of [-1, 1])
        piece(
          models,
          0xabdadb,
          x - sign * 2.6,
          0.08,
          z + a * 0.92,
          3,
          0.06,
          0.11,
          sign * a * 0.27,
        );
    } else if (branchName === "Fleet") {
      part(0x503930, 0, 0.29, 0, 4.6, 0.66, 1.31);
      part(coat, 0, 0.68, 0, 3.9, 0.28, 1.5);
      part(0x382b23, 0, 2, 0, 0.15, 3.7, 0.15);
      part(0x59372b, 1.98, 0.48, 0, 1.3, 0.55, 0.81);
      part(0x944b23, -1.7, 1.02, 0, 0.94, 0.42, 1.14);
      piece(models, 0xffefc7, x, y + 2.37, z, 2.55, 1.93, 0.14, -sign * 0.46);
      piece(models, paint, x, y + 2.43, z, 2.59, 0.36, 0.2, -sign * 0.46);
      piece(models, coat, x, y + 1.34, z, 2.75, 0.14, 0.16, -sign * 0.46);
      for (const a of [-1, 1])
        piece(
          models,
          0x91d3ce,
          x - 2.05 * sign,
          0.014,
          z + a * 0.95,
          2.7,
          0.04,
          0.095,
          a * sign * 0.3,
        );

      part(paint, -0.68, 3.91, 0, 1.52, 0.52, 0.12);
    } else if (branchName === "Armor") {
      for (const side of [-1, 1])
        part(0x333837, 0, 0.38, side * 0.68, 3, 0.76, 0.45);
      part(coat, 0, 0.79, 0, 3.2, 0.69, 1.6);
      part(paint, 0.13, 1.4, 0, 1.65, 0.65, 1.21);
      part(0x302e2c, 1.65, 1.44, 0, 2.1, 0.2, 0.24);
      part(coat, -0.22, 1.79, 0, 0.55, 0.17, 0.52);
      part(coat, -1.35, 1.22, 0, 0.44, 0.19, 0.94);
      for (const side of [-1, 1])
        for (let n = -2; n <= 2; n++)
          part(0x545651, n * 0.58, 0.42, side * 0.93, 0.35, 0.42, 0.11);
    } else {
      const rider = tier === 2 && n % 5 === 1;
      if (rider) {
        const hide = n % 2 ? 0x633b2c : 0xb06d39;
        for (const dx of [-0.53, 0.53])
          for (const dz of [-0.2, 0.2])
            part(
              hide,
              dx + 0.12 * Math.sin(t * 6 + dz * 9 + dx),
              0.49,
              dz,
              0.16,
              0.99,
              0.14,
            );
        part(hide, 0, 1, 0, 1.62, 0.66, 0.6);
        part(hide, 0.65, 1.44, 0, 0.42, 0.75, 0.52);
        part(hide, 0.91, 1.76, 0, 0.7, 0.36, 0.39);
        part(coat, 0, 1.28, 0, 0.75, 0.35, 0.69);
        part(0x38251e, -0.85, 0.75, 0, 0.18, 0.81, 0.18);
        y += 0.91;
      }
      for (const side of [-1, 1])
        part(
          0x36383d,
          side * Math.sin(t * 5 + n) * 0.08,
          0.28,
          0.15 * side,
          0.24,
          0.52,
          0.19,
        );
      part(
        tier === 0
          ? 0x91644a
          : tier === 2
            ? 0x859498
            : tier >= 5
              ? 0x4f634b
              : paint,
        0,
        0.76,
        0,
        0.5,
        0.67,
        0.61,
      );
      part(paint, 0, 0.98, 0, 0.56, 0.14, 0.67);
      part(
        [0xc48b5f, 0x955e46, 0xe0b591][(n + w.sides[k]) % 3],
        0,
        1.24,
        0,
        0.43,
        0.39,
        0.44,
      );
      part(
        tier === 2 ? 0xb9bbaf : tier >= 4 ? 0x515d49 : coat,
        0,
        1.46,
        0,
        0.61,
        tier === 3 ? 0.41 : 0.2,
        0.57,
      );
      part(coat, 0.28, 0.88, 0.25, 0.47, 0.18, 0.18);
      if (tier < 3) {
        if (tier === 1 && n % 3 === 1) {
          part(0x6a3d21, 0.62, 1, 0.14, 0.08, 1.09, 0.09);
          for (const h of [-1, 1])
            piece(
              models,
              0x885634,
              x + 0.51 * sign,
              y + 1 + h * 0.55,
              z + 0.14,
              0.1,
              0.4,
              0.1,
              0,
              sign * h * 0.66,
            );
          part(0xf5ebbf, 0.37, 1, 0.14, 0.05, 1.37, 0.03);
        } else {
          part(0x553720, 0.82, 0.93, 0.31, 1.97, 0.09, 0.09);
          part(
            tier === 0 ? 0xa39277 : 0xd6d8c9,
            1.98,
            0.93,
            0.31,
            0.42,
            0.14,
            0.14,
          );
          if (tier > 0) {
            part(0x7e522a, 0.41, 0.84, -0.17, 0.15, 0.92, 0.64);
            part(paint, 0.5, 0.84, -0.17, 0.06, 0.71, 0.44);
            part(0xdda655, 0.55, 0.84, -0.17, 0.09, 0.2, 0.2);
          }
        }
      } else {
        const len = tier === 3 ? 1.7 : tier === 4 ? 1.21 : 0.91;
        part(0x3e2f21, 0.26, 0.96, 0.32, 0.82, 0.17, 0.15);
        part(0x282b2b, 0.5 + len / 2, 0.99, 0.32, len, 0.1, 0.1);
        if (tier >= 4) {
          part(0x292e2c, 0.47, 0.84, 0.32, 0.18, 0.34, 0.12);
          part(0x474c3b, -0.34, 0.81, 0, 0.28, 0.67, 0.53);
        }
        if (tier === 4 && n % 7 === 3) {
          for (const dz of [-0.46, 0.46])
            part(0x333731, 0.91, 0.39, dz, 0.73, 0.73, 0.18);
          part(0x4e5543, 1.1, 0.81, 0, 0.8, 0.89, 0.85);
          part(0x31322d, 1.88, 0.99, 0, 1.7, 0.22, 0.24);
        }
        if (tier === 7 && n === 2) {
          const h = 4 + 0.27 * Math.cos(t * 3);
          part(coat, 0.1, h, 0, 0.46, 0.34, 1.84);
          for (const dz of [-0.76, 0.76])
            part(0xb7ccc9, 0, h + 0.24, dz, 1.05, 0.07, 0.5);
          part(paint, 0.32, h - 0.17, 0, 0.24, 0.21, 0.24);
        }
      }
      if (n === 0) {
        part(0x3a251e, -0.3, 1.7, 0, 0.1, 3.2, 0.1);
        part(paint, -1.02, 2.94, 0, 1.5, 0.88, 0.09);
      }
    }
  }
  function works(k, t) {
    const op = w.operations;
    if (!op) return;
    const sign = k ? -1 : 1,
      base = -44 * sign,
      paint = tones[k],
      coat = shades[k];
    // The defended perimeter, ammunition sheds and memorial field are
    // generated from the same snapshot as the replayed formations.
    const fort = w.impact?.[k]?.fort ?? op.fort?.[k] ?? 0;
    if (fort > 0.1) {
      const h = 1.12 + 3.2 * fort;
      for (const a of [-1, 1]) {
        piece(models, 0x958672, base, h / 2, a * 5, 10.6, h, 0.75);
        piece(models, 0xa59a89, base + 5 * sign, h / 2, a * 3.15, 0.66, h, 3.9);
        for (let n = -4; n <= 4; n += 2)
          piece(models, 0xc0b39a, base + n, h + 0.26, a * 5, 1.05, 0.58, 0.7);
      }
    }
    for (let d = 0; d < op.depots[k]; d++) {
      const x = base + sign * (d * 3.5 - 4.5),
        z = 10.7,
        h = height(x, z);
      piece(models, 0x806345, x, h + 0.85, z, 3.15, 1.7, 3.55);
      for (const a of [-1, 1])
        piece(
          models,
          coat,
          x + a * 0.83,
          h + 2,
          z,
          2,
          0.28,
          3.95,
          0,
          -a * 0.35,
        );
      piece(models, 0x352d28, x, h + 0.65, z - 1.79, 1.7, 1.32, 0.11);
      for (let p = 0; p < 3; p++)
        piece(
          models,
          0xb18b56,
          x + 1.2,
          h + 0.32 + (p % 2) * 0.6,
          z - 2.3 - Math.floor(p / 2) * 0.8,
          0.63,
          0.62,
          0.64,
        );
    }
    const markers = Math.min(30, Math.ceil(Math.log2(1 + op.graves[k]) * 2));
    for (let m = 0; m < markers; m++) {
      const x = base - sign * (7 + (m % 6) * 1.06),
        z = 11 + Math.floor(m / 6) * 1.5,
        h = height(x, z);
      piece(models, 0x59644f, x, h + 0.055, z, 0.65, 0.12, 1.32);
      piece(models, 0xe4d9be, x, h + 0.43, z + 0.39, 0.54, 0.86, 0.21);
    }
    for (let n = 0; n < op.guns[k]; n++) {
      const x = base + sign * 11,
        z = 5.5 + n * 1.9,
        h = height(x, z),
        f = (t * 0.36 + 0.31 * n + 0.18 * k) % 1;
      const recoil = op.bombard[k] ? 0.39 * Math.max(0, 1 - f * 7) : 0;
      piece(models, coat, x, h + 0.45, z, 2.4, 0.56, 1.14);
      for (const a of [-1, 1])
        piece(
          models,
          0x272e34,
          x + sign * 0.25,
          h + 0.59,
          z + a * 0.65,
          1.11,
          1.08,
          0.19,
        );
      piece(
        models,
        0x475157,
        x + sign * (1 - recoil),
        h + 1.32,
        z,
        3.65,
        0.44,
        0.53,
        0,
        sign * 0.36,
      );
      piece(models, paint, x - sign * 0.91, h + 1.04, z, 0.62, 0.33, 1.32);
      if (!op.bombard[k]) continue;
      const targets = op.contact
        .map((b, j) => (b ? j : -1))
        .filter((j) => j >= 0);
      const j = targets[n % targets.length];
      if (j == null) continue;
      const dx = positions[j] + sign * 4.2,
        dz = Z[j];
      if (f < 0.7) {
        const u = f / 0.7;
        piece(
          fx,
          0xffc247,
          x + sign * 2.72 + (dx - x - sign * 2.72) * u,
          2 + u * (1 - u) * 45,
          z + (dz - z) * u,
          0.65,
          0.53,
          0.53,
        );
      } else {
        const u = (f - 0.7) / 0.3;
        for (let m = 0; m < 7; m++)
          piece(
            fx,
            u < 0.22 ? 0xff8b36 : 0x72645a,
            dx + u * Math.sin(m) * 2,
            u * (m + 2) + 0.52,
            dz + u * Math.cos(m) * 2,
            1 + u,
            1 + u,
            1 + u,
          );
      }
    }
    if (op.landing[k]) {
      const x = positions[0] - sign * 6,
        tide = shore(x);
      for (let r = 0; r < 2; r++) {
        const f = (t * 0.09 + r * 0.5) % 1,
          z = tide - 5 + f * 4.6;
        const px = x + r * 2.9;
        piece(models, coat, px, 0.22, z, 1.56, 0.59, 2.6);
        piece(models, paint, px, 0.54, z, 1.61, 0.18, 2.65);
        for (let n = 0; n < 3; n++)
          piece(
            models,
            0x40484b,
            px + 0.26 * Math.cos(n * 2),
            0.92,
            z + n * 0.55 - 0.6,
            0.42,
            0.61,
            0.42,
          );
        if (f > 0.5)
          soldier(
            px,
            height(px, tide + 1) + 0.07,
            tide + 1 + 4 * (f - 0.5),
            k,
            sign,
            "Infantry",
            1,
            t,
          );
      }
    }
  }
  function trench(px, z, sign, level) {
    if (!level) return;
    const length = Math.round(3 + level * 6);
    for (let a = -length; a <= length; a++) {
      const x = px + sign * (1.8 + 0.29 * Math.sin(a * 1.5)),
        pz = z + a * 0.78,
        h = height(x, pz);
      if (h < 0 || Math.abs(pz) < 1.72) continue;
      piece(models, 0x46382e, x, h + 0.07, pz, 1.48, 0.17, 0.84);
      piece(models, 0xa47e4f, x + sign * 0.77, h + 0.34, pz, 0.67, 0.65, 0.83);
      if (level > 0.5)
        piece(
          models,
          0xb9a170,
          x + sign * 0.66,
          h + 0.82,
          pz,
          0.56,
          0.32,
          0.75,
        );
    }
  }
  function render(time) {
    const t = time * 0.001,
      dt = clamp(t - last, 0, 0.1);
    last = t;
    models.count = 0;
    fx.count = 0;
    for (let j = 0; j < 3; j++)
      positions[j] +=
        (frontX(w.fronts[j]) - positions[j]) * (1 - Math.exp(-dt * 3));
    if (track >= 0) aim.set(positions[track], 0, Z[track]);
    center.lerp(aim, 1 - Math.exp(-dt * 6));
    scale += (zoom - scale) * (1 - Math.exp(-dt * 6));
    const side = document.getElementById("drawer").getBoundingClientRect();
    const width = innerWidth > 850 ? side.left : innerWidth;
    const bottom = innerWidth > 850 ? innerHeight - 80 : side.top;
    const freeH = Math.max(150, bottom - 80);
    const pp = Math.min(width / 112, freeH / 60) * scale;
    cam.left = -width / 2 / pp;
    cam.right = (innerWidth - width / 2) / pp;
    cam.top = (80 + freeH / 2) / pp;
    cam.bottom = cam.top - innerHeight / pp;
    cam.position.copy(center).add(v.set(0, 94, 74));
    cam.lookAt(center);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    works(0, t);
    works(1, t);
    const moving = w.operations?.units;
    for (let j = 0; j < 3; j++) {
      const x = positions[j],
        z = Z[j];
      if (j < 2)
        for (let m = 0; m < 24; m++) {
          const rate = m / 24,
            px = x + (positions[j + 1] - x) * rate,
            pz = z + rate * 17;
          piece(
            models,
            0xffdc79,
            px,
            Math.max(0.56, height(px, pz) + 0.12),
            pz,
            0.19,
            0.08,
            0.45,
          );
        }
      for (let k = 0; k < 2; k++) {
        const cmd = w.theater.commands[k],
          sign = k ? -1 : 1,
          count = w.forces[k][j],
          base = -44 * sign;
        const engaged =
            !w.blocked && (!w.operations || w.operations.contact[j]),
          division = moving?.find((u) => u.home === w.sides[k] && u.lane === j),
          goal = k ? 1 - w.fronts[j] : w.fronts[j],
          approach = engaged
            ? 1
            : clamp((division?.progress || 0) / Math.max(0.01, goal), 0, 1),
          type = branch(terrain[j], cmd),
          ship = type === "Fleet",
          large = ship || type === "Armor",
          shoreUnit = type === "Shore guard",
          unitZ = shoreUnit ? -5.5 : z,
          px = bankX(
            base +
              (x - base) * approach -
              sign * (large ? 5 : 3.4) * approach +
              sign * 9 * (1 - approach),
            unitZ,
            sign,
            river && !ship,
          );
        const intact = !(cmd.isolated && j === 1) && !cmd.besieged;
        const tag = labels[2 * j + k];
        v.set(px - sign * 3.1, 1, z - (ship ? 6.6 : 4.5)).project(cam);
        const sx = ((1 + v.x) * innerWidth) / 2,
          sy = ((1 - v.y) * innerHeight) / 2;
        tag.hidden =
          !count || sx < 0 || sx > width || sy < 80 || sy > bottom - 3;
        tag.style.top = sy + "px";
        const follow =
          w.following?.wing === j && w.following.side === k
            ? w.following
            : null;
        tag.style.borderColor = follow ? "#ffe794" : "";
        const caption = follow
          ? `B${follow.id + 1} · ${follow.alive} / ${count.toLocaleString()}`
          : (intact || count === 0 ? "" : "× ") + count.toLocaleString();
        if (tag.textContent !== caption) tag.textContent = caption;
        const counter = counters[2 * j + k];
        counter.x = sx;
        // Reserve space for the longest digits and the counter's padding.
        // Avoid forcing a layout read per formation on every frame.
        counter.half = (innerWidth <= 850 ? 9 : 13) + 4.25 * caption.length;
        if (cmd.besieged && j === 1) {
          for (let m = 0; m < 22; m++) {
            const f = (t * 0.43 + m / 22) % 1;
            piece(
              fx,
              f < 0.22 ? 0xff882d : 0x615d59,
              base + 3 * Math.sin(m) + f * 3,
              3 + f * 9,
              3 * Math.cos(m),
              1 + f,
              1 + f,
              1 + f,
            );
          }
        }
        if (!count) continue;
        if (w.operations && !ship)
          trench(px, unitZ, sign, w.operations.trenches[k][j]);
        const n = Math.min(
          count,
          large
            ? Math.min(ship ? 3 : 6, Math.ceil(Math.log10(count + 1) * 1.25))
            : Math.ceil(Math.log10(count + 1) * 4.5),
        );
        for (let m = 0; m < n; m++) {
          const rows = large || shoreUnit ? 3 : 6;
          const u = px - sign * Math.floor(m / rows) * (large ? 3.7 : 1.18),
            v =
              unitZ +
              ((m % rows) - (Math.min(n, rows) - 1) / 2) * (large ? 2.55 : 1.1);
          const X = bankX(u, v, sign, river && !ship);
          const bridge = river && Math.abs(v) < 3.1 && Math.abs(X) < 5.6;
          if (bridge && Math.abs(v) > 1.85)
            piece(models, 0x886039, X, 0.29, v, 3.4, 0.24, 1.5);
          soldier(
            X,
            Math.max(
              0.02,
              height(X, v),
              bridge ? 0.5 : Math.abs(v) < 1.6 ? 0.35 : 0,
            ) + (ship ? 0.1 * Math.sin(t * 2 + u + v) : 0),
            v,
            k,
            sign,
            type,
            m,
            t,
          );
        }
        for (let m = 0; m < 20; m++) {
          if (!intact && m % 4 < 2) continue;
          const f = m / 20;
          piece(
            models,
            intact ? tones[k] : 0xf56241,
            base + (px - base) * f,
            Math.max(0.52, height(base + (px - base) * f, f * unitZ) + 0.12),
            f * unitZ,
            0.67,
            0.12,
            0.22,
          );
        }
        if (
          intact &&
          !w.blocked &&
          w.supply[k] > 0.1 &&
          (!w.operations ||
            w.operations.delivery[k] > 0 ||
            w.operations.convoys.some((q) => q.home === w.sides[k]))
        ) {
          const f = (t * 0.085 + 0.31 * j + 0.23 * k) % 1;
          piece(
            models,
            tones[k],
            base + (px - base) * f,
            0.88,
            f * unitZ,
            1.56,
            0.72,
            0.83,
          );
        }
        if (cmd.air && j === 1 && engaged) {
          const u = (((t * 0.087 + k * 0.57) % 1) - 0.5) * 105 * sign,
            h = 8 + Math.sin(t),
            a = k ? 9 : -7;
          piece(models, shades[k], u, h, a, 5, 0.56, 0.71);
          piece(models, tones[k], u + 0.22 * sign, h, a, 1.32, 0.32, 5);
          piece(models, tones[k], u - 2 * sign, h + 0.37, a, 0.83, 1, 1.8);
        }
        if (engaged && w.forces[1 - k][j] && w.history.length > 1) {
          const gear = w.line?.gear[k],
            era = gear ? (gear.issue >= 0.5 ? gear.tier : gear.old) : 4;
          const f =
            (t * (era < 3 ? 0.43 : era === 3 ? 0.67 : 1.28) +
              j * 0.32 +
              k * 0.56) %
            1;
          if (f < 0.58) {
            const u = f / 0.58;
            piece(
              fx,
              era < 3 ? 0x604224 : 0xffcd61,
              px + sign * 2 * Math.abs(px - x) * u,
              1.51 + (era < 3 ? 12 : 1.4) * u * (1 - u),
              z,
              era < 3 ? 0.96 : 0.47,
              0.17,
              0.17,
            );
          } else {
            const u = (f - 0.58) / 0.42;
            for (let m = 0; m < 5; m++)
              piece(
                fx,
                era < 3 ? 0xb09c76 : u < 0.25 ? 0xffb141 : 0x837764,
                x + sign * Math.abs(px - x) + u * Math.sin(m * 4),
                0.6 + u * (m + 1),
                z + u * Math.cos(m * 4),
                0.8 + u,
                0.8 + u,
                0.8 + u,
              );
          }
        }
      }
    }
    for (let j = 0; j < 6; j += 2) {
      const a = counters[j],
        b = counters[j + 1];
      const left = labels[j],
        right = labels[j + 1];
      if (!left.hidden && !right.hidden) {
        const spacing = a.half + b.half + 8;
        const spread = Math.max(0, (spacing - (b.x - a.x)) / 2);
        a.x -= spread;
        b.x += spread;
        a.x = clamp(a.x, a.half + 3, width - b.half - spacing - 3);
        b.x = clamp(b.x, a.x + spacing, width - b.half - 3);
      }
      left.style.left = clamp(a.x, a.half + 3, width - a.half - 3) + "px";
      right.style.left = clamp(b.x, b.half + 3, width - b.half - 3) + "px";
    }
    for (const mesh of [models, fx]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    renderer.shadowMap.autoUpdate = true;
    renderer.render(scene, cam);
  }
  return {
    render,
    update(frame) {
      w = frame;
    },
    sector(j) {
      track = j;
      zoom = j < 0 ? 1 : 2.82;
      if (j < 0) aim.set(0, 0, 0);
    },
    zoom(f) {
      zoom = clamp(zoom / f, 0.8, 4.5);
    },
    pan(dx, dy) {
      track = -1;
      aim.x = clamp(aim.x - dx / (scale * 7), -45, 45);
      aim.z = clamp(aim.z - dy / (scale * 5), -24, 24);
    },
    dispose() {
      wrap.remove();
      sun.shadow.dispose();
      scene.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
      });
      for (const asset of [cube, cone, rock, geo, mat, ground.material])
        asset.dispose();
    },
  };
}
