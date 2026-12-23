import { portTraffic } from "./industry.js";
import { streets } from "./streets.js";
import { wildlife } from "./wildlife.js";
import { oceanMaterial } from "./sky.js";
import * as T from "./vendor/three.module.js";
export function structures({
  district,
  types,
  lots,
  root,
  box,
  add,
  extent,
  t,
  modern,
  detail,
  c,
  rand,
}) {
  const p = detail.society,
    extra = p?.work || c.work || [];
  const publicLots = extra.flatMap((workers, k) => (workers ? [k] : []));
  // Reserve real lots for public facilities before thinning the outer blocks.
  for (let k = 0; k < publicLots.length; k++) {
    if (types.length === lots.length) types.pop();
    types.splice(Math.min(8 + k, types.length), 0, publicLots[k] + 8);
  }
  if (modern) {
    for (let i = -extent + 6; i <= extent - 6; i += 12) {
      for (let j = -extent + 6; j <= extent - 6; j += 12) {
        for (let l = 0; l < 4; l++)
          box(
            i - 0.42 + l * 0.27,
            0.135,
            j + 0.79,
            0.14,
            0.025,
            0.36,
            0xe8e7d7,
          );
        if (Math.abs(i) > 25) continue;
        box(i + 0.72, 1.1, j + 0.8, 0.055, 2.2, 0.055, 0x555960);
        box(i + 0.67, 2.2, j + 0.8, 0.36, 0.13, 0.17, 0xffd598);
      }
    }
    for (let side of [-1, 1]) {
      const sideX = side * 1.25;
      for (let z = -extent; z < extent; z += 5) {
        box(sideX, 0.07, z, 0.046, 0.14, 4.95, 0x6d6563);
        for (let k = -2; k <= 2; k++)
          box(sideX, 0.145, z + k, 0.48, 0.1, 0.09, 0x5a4842);
      }
      box(sideX, 0.22, 0, 0.08, 0.08, extent * 2, 0x899198);
    }
  }
  if (t.river && (!p || p.infrastructure > 0.17)) {
    const x = -extent - 7;
    box(x, 0.28, 0, 19, 0.3, 1.6, 0x857765);
    for (const k of [-1, 1]) {
      box(x, 0.63, k * 0.8, 19, 0.07, 0.08, 0x424647);
      for (let i = -9; i <= 9; i++)
        box(x + i, 0.5, k * 0.8, 0.08, 0.38, 0.08, 0x64594c);
    }
    if (c.era > 1) {
      for (let i = -6; i <= 6; i++)
        box(x + i, 1.3, 4, 0.38, 2.6, 0.51, 0xa69a82);
      box(x, 2.7, 4, 13, 0.3, 0.65, 0xc5bca8);
    }
  }
  if (t.h > 1850) {
    box(0, 3, -extent, 16, 7, 6, 0x837a6c);
    box(0, 1.6, -extent + 3.02, 2.2, 3.2, 0.14, 0x171819);
  }
  if (c.era >= 9) {
    for (let i = -extent; i <= extent; i += 12) {
      const z = -extent - 4;
      box(i, 3, z, 0.15, 6, 0.16, 0x535563);
      box(i, 5.6, z, 1.75, 0.1, 0.1, 0x393e4a);
      for (const k of [-0.7, 0, 0.7])
        box(i + 6, 5.56, z + k, 12, 0.032, 0.032, 0x30323a);
    }
  }
  if (c.scars > 0 && lots.length > 0) {
    box(0, 0.86, 3, 0.68, 1.72, 0.68, 0x858a89);
    add("cone", 0, 2, 3, 0.78, 0.55, 0.78, 0xc1b8a1);
  }
}
export function activity(root, c, d, extent, rand) {
  const camp = d.city?.district.level === 0,
    scene = new T.Group();
  root.add(scene);
  let motion = [],
    fire = [],
    night = [];
  const weather = d.society?.weather || c?.weather,
    wet =
      weather === "Rain" ||
      weather === "Hurricane" ||
      weather === "Snow" ||
      weather === "Blizzard";
  const particleCount = wet ? 1100 : 0;
  const train = !!(c?.era >= 9 && !camp),
    coast = d.zone === "Coast";
  const add = (array, shape, material, n, step) => {
    if (!n) return;
    const mesh = new T.InstancedMesh(shape, material, n);
    mesh.frustumCulled = false;
    scene.add(mesh);
    const obj = new T.Object3D();
    array.push((time) => {
      for (let i = 0; i < n; i++) {
        step(obj, i, time);
        obj.updateMatrix();
        mesh.setMatrixAt(i, obj.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
    return mesh;
  };
  const box = () => new T.BoxGeometry(),
    mat = (color) => new T.MeshStandardMaterial({ color });
  if (c?.n && d.life) streets(root, c, d, extent, scene, add, motion, mat, box);
  wildlife(root, d, c, extent, motion, add, box, mat);
  if (train)
    add(motion, box(), mat(0x456880), 9, (o, i, time) => {
      o.position.set(
        1.25,
        0.53,
        ((time * 3 + i * 1.67) % (2 * extent)) - extent,
      );
      o.scale.set(0.48, 0.57, 1.54);
    });
  if (d.life) portTraffic(root, c, d, scene, motion);
  if (c?.era >= 12)
    add(motion, box(), mat(0xd6e6e9), 2, (o, i, time) => {
      o.position.set(((time * 18) % 300) - 150, 24, 1);
      o.scale.set(i ? 0.33 : 3, 0.21, i ? 3 : 0.45);
    });
  const lights = (root.userData.lots || []).slice(0, 500);
  const bulbs = add(
    night,
    new T.SphereGeometry(0.085, 5, 5),
    new T.MeshBasicMaterial({ color: 0xffc975 }),
    lights.length,
    (o, i) => o.position.set(lights[i].x + 0.7, 1.04, lights[i].z + 1),
  );
  const fireCount = Math.min(
    lights.length,
    Math.ceil((c?.damage > 0.08 ? c.damage : 0) * 28),
  );
  const smoke = add(
    fire,
    new T.DodecahedronGeometry(0.63),
    new T.MeshBasicMaterial({
      color: 0x504e48,
      transparent: true,
      opacity: 0.36,
    }),
    fireCount * 7,
    (o, i, time) => {
      const p = lights[Math.floor(i / 7)],
        h = (i + time * 1.2) % 7;
      o.position.set(p.x + h * 0.26, h + 1, p.z);
      o.scale.setScalar(h * 0.28);
    },
  );
  add(
    fire,
    new T.ConeGeometry(0.6, 2, 6),
    new T.MeshBasicMaterial({ color: 0xff7725 }),
    fireCount,
    (o, i, time) => {
      const p = lights[i];
      o.position.set(p.x, 1, p.z);
      o.scale.y = 1.4 + 0.5 * Math.cos(time * 8 + i);
    },
  );
  const rain = add(
    motion,
    box(),
    new T.MeshBasicMaterial({
      color: 0xcde8ff,
      transparent: true,
      opacity: 0.55,
    }),
    particleCount,
    (o, i, time) => {
      o.position.set(
        Math.sin(i * 127) * 43,
        22 - ((i * 3.4 + time * 8) % 24),
        Math.sin(i * 413) * 42,
      );
      o.scale.set(0.02, weather === "Snow" ? 0.05 : 0.36, 0.02);
    },
  );
  if (coast || d.zone === "Ocean") {
    const shore = camp && coast && d.zone !== "Ocean";
    const water = new T.PlaneGeometry(480, 420, shore ? 480 : 120, 96);
    water.rotateX(-Math.PI / 2);
    if (shore) {
      // Concentrate the mesh at the beach and follow the sand line.
      const p = water.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          v = (p.getZ(i) + 210) / 420;
        p.setZ(
          i,
          -210 +
            420 * v * v +
            (Math.sin(x * 0.33) * 1.6 + Math.cos(x * 0.63) * 0.5) * (1 - v),
        );
      }
      water.computeBoundingSphere();
    }
    const shader = oceanMaterial();
    const ocean = new T.Mesh(water, shader);
    ocean.position.set(
      0,
      0.14,
      d.zone === "Ocean" ? 0 : 210 + (shore ? 10.35 : extent + 28),
    );
    root.userData.water = ocean;
    scene.add(ocean);
    motion.push((time) => (shader.uniforms.time.value = time));
  }
  root.userData.run = (time, day, weatherOn) => {
    if (root.userData.water)
      root.userData.water.material.uniforms.sun.value = day;
    root.userData.cascade?.(time);
    if (root.userData.leaves)
      root.userData.leaves.material.color.setRGB(
        1,
        0.88 + 0.12 * Math.cos(time * 0.047),
        0.75 + 0.2 * Math.cos(time * 0.047),
      );
    if (rain) rain.visible = weatherOn;
    if (bulbs) bulbs.visible = day < 0.85;
    for (const fn of motion) fn(time);
    for (const fn of fire) fn(time);
    if (day < 0.85) for (const fn of night) fn(time);
  };
}
