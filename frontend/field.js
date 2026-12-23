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
  const models = batch(cube, 2350),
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
    return (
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
      .set(y > 4 ? 0x89877b : y > 2 ? 0x7d855f : beach ? 0xd9b37c : 0x7e9c53)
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

  function soldier(x, y, z, k, sign, branchName, n, t) {
    const paint = tones[k],
      coat = shades[k];
    const part = (col, dx, dy, dz, a, b, c) =>
      piece(models, col, x + dx * sign, y + dy, z + dz, a, b, c);
    if (branchName === "Fleet") {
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
      part(paint, 0, 0.76, 0, 0.5, 0.67, 0.61);
      part(0xc48b5f, 0, 1.24, 0, 0.43, 0.39, 0.44);
      part(coat, 0, 1.46, 0, 0.61, 0.2, 0.57);
      part(0x3b3225, 0.49, 0.95, 0.32, 1.19, 0.13, 0.15);
      if (n === 0) {
        part(0x3a251e, -0.3, 1.7, 0, 0.1, 3.2, 0.1);
        part(paint, -1.02, 2.94, 0, 1.5, 0.88, 0.09);
      }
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
    for (let j = 0; j < 3; j++) {
      const x = positions[j],
        z = Z[j];
      if (j < 2)
        for (let m = 0; m < 24; m++) {
          const rate = m / 24,
            px = x + (positions[j + 1] - x) * rate,
            pz = z + rate * 17;
          piece(models, 0xffdc79, px, 0.56, pz, 0.19, 0.08, 0.45);
        }
      for (let k = 0; k < 2; k++) {
        const cmd = w.theater.commands[k],
          sign = k ? -1 : 1,
          count = w.forces[k][j],
          base = -44 * sign;
        const type = branch(terrain[j], cmd),
          ship = type === "Fleet",
          large = ship || type === "Armor",
          shoreUnit = type === "Shore guard",
          unitZ = shoreUnit ? -5.5 : z,
          px = bankX(x - sign * (large ? 5 : 3.4), unitZ, sign, river && !ship);
        const intact = !(cmd.isolated && j === 1) && !cmd.besieged;
        const tag = labels[2 * j + k];
        v.set(px - sign * 3.1, 1, unitZ - (ship ? 6.6 : 4.5)).project(cam);
        const sx = ((1 + v.x) * innerWidth) / 2,
          sy = ((1 - v.y) * innerHeight) / 2;
        tag.hidden = sx < 0 || sx > width || sy < 80 || sy > bottom - 3;
        tag.style.left = sx + "px";
        tag.style.top = sy + "px";
        const caption =
          (intact || count === 0 ? "" : "× ") + count.toLocaleString();
        if (tag.textContent !== caption) tag.textContent = caption;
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
            0.52,
            f * unitZ,
            0.67,
            0.12,
            0.22,
          );
        }
        if (intact && w.supply[k] > 0.1) {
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
        if (cmd.air && j === 1) {
          const u = (((t * 0.087 + k * 0.57) % 1) - 0.5) * 105 * sign,
            h = 8 + Math.sin(t),
            a = k ? 9 : -7;
          piece(models, shades[k], u, h, a, 5, 0.56, 0.71);
          piece(models, tones[k], u + 0.22 * sign, h, a, 1.32, 0.32, 5);
          piece(models, tones[k], u - 2 * sign, h + 0.37, a, 0.83, 1, 1.8);
        }
        if (w.forces[1 - k][j] && w.history.length > 1) {
          const f = (t * 0.64 + j * 0.32 + k * 0.56) % 1;
          if (f < 0.58) {
            const u = f / 0.58;
            piece(
              fx,
              0xffcd61,
              px + sign * 2 * Math.abs(px - x) * u,
              1.51 + 10 * u * (1 - u),
              z,
              0.47,
              0.47,
              0.47,
            );
          } else {
            const u = (f - 0.58) / 0.42;
            for (let m = 0; m < 5; m++)
              piece(
                fx,
                u < 0.25 ? 0xffb141 : 0x837764,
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
