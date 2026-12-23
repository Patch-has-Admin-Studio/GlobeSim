import * as T from "./vendor/three.module.js";
export function foliage(pine) {
  const v = [],
    colors = [],
    normals = [];
  let seed = pine ? 321 : 671;
  const rand = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const ivy = new T.Color();
  function triangle(a, b, c, col) {
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    if (normal.dot(a) < 0) {
      [b, c] = [c, b];
      normal.negate();
    }
    for (const p of [a, b, c]) {
      v.push(...p.toArray());
      colors.push(...col.toArray());
      normals.push(...normal.toArray());
    }
  }
  for (let i = 0; i < (pine ? 20 : 21); i++) {
    const angle = i * 2.4,
      level = rand(),
      r = pine
        ? 0.35 * (1 - level)
        : 0.36 * Math.sqrt(1 - (level * 2 - 1) ** 2);
    const center = new T.Vector3(
      Math.cos(angle) * r,
      (level - 0.5) * 0.83,
      Math.sin(angle) * r,
    );
    const size = pine ? 0.23 - level * 0.14 : 0.19 + rand() * 0.09;
    const top = center.clone().add(new T.Vector3(0, size * 1.26, 0)),
      bottom = center.clone().add(new T.Vector3(0, -size * 0.65, 0));
    const ring = Array.from({ length: 6 }, (_, j) =>
      center
        .clone()
        .add(
          new T.Vector3(
            Math.sin((j * Math.PI) / 3) * size,
            (rand() - 0.6) * size,
            Math.cos((j * Math.PI) / 3) * size,
          ),
        ),
    );
    for (let j = 0; j < 6; j++) {
      const a = ring[j],
        b = ring[(j + 1) % 6];
      ivy
        .setRGB(1.03, 1.04, 0.84)
        .multiplyScalar(0.56 + rand() * 0.39 + level * 0.52);
      triangle(a, b, top, ivy);
      triangle(b, a, bottom, ivy.clone().multiplyScalar(0.6));
    }
  }
  const g = new T.BufferGeometry();
  for (const [name, array] of [
    ["position", v],
    ["normal", normals],
    ["color", colors],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(array, 3));
  return g;
}
export function meadows(root, t, shore, mountain, rand, add) {
  const grass = [],
    cols = [];
  for (let i = 0; i < 12000; i++) {
    const x = rand() * 42 - 21,
      z = rand() * 40 - 20;
    if (Math.hypot(x, z) < 6 || z > shore(x) - 1.2 || rand() > t.rain + 0.23)
      continue;
    const h = 0.05 + rand() * 0.27,
      w = 0.035;
    grass.push(x - w, 0, z, x + w, 0, z, x + Math.sin(i) * 0.1, h, z + 0.04);
    const tone = new T.Color(
      t.rain < 0.36 ? 0xaa8347 : 0x5b702c,
    ).multiplyScalar(rand() * 0.6 + 0.61);
    cols.push(
      ...tone.toArray(),
      ...tone.toArray(),
      ...tone.multiplyScalar(1.86).toArray(),
    );
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(grass, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  const season = { value: 0 };
  mat.onBeforeCompile = (s) => {
    s.uniforms.season = season;
    s.vertexShader =
      "uniform float season;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
    transformed.x+=position.y*.24*sin(position.x*.6+position.z*.9+season*1.6);`,
      );
  };
  const patch = new T.Mesh(g, mat);
  const hemi = root.position.y < 0 ? -1 : 1;
  const leafCycle = () => {
    const time = performance.now() * 0.001;
    season.value = time;
    const warmth = hemi * Math.sin(time * 0.047);
    const fall =
      Math.max(0, -hemi * Math.cos(time * 0.047)) *
      Math.min(1, Math.abs(root.position.y) * 2);
    mat.color.setRGB(1 + 0.24 * fall, 0.9 + warmth * 0.09, 0.88 - 0.2 * fall);
    if (root.userData.leaves)
      root.userData.leaves.material.color.setRGB(
        1 + fall * 2,
        0.91 + 0.09 * warmth - 0.32 * fall,
        0.86 - 0.45 * fall,
      );
  };
  patch.onBeforeRender = leafCycle;
  patch.receiveShadow = true;
  root.add(patch);
  if (mountain) {
    for (let i = 0; i < 42; i++) {
      const x = i - 21,
        z = -17 - 3 * Math.sin(i * 0.63);
      const h = 6 + Math.cos(i * 0.44) * 2 + rand() * 3;
      add("rock", x, h * 0.23, z, 5, h, 6, 0x746e67);
      if (h > 8) add("rock", x, h * 0.72, z, 3.8, 1.2, 4.4, 0xe5e9ef);
    }
  }
}
export function beach(root, shore) {
  const geom = new T.PlaneGeometry(68, 10, 340, 12);
  geom.rotateX(-Math.PI / 2);
  const v = geom.attributes.position,
    colors = [];
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i),
      a = v.getZ(i) / 10 + 0.5;
    v.setXYZ(
      i,
      x,
      0.091 + Math.sin(x * 0.7) * 0.007,
      shore(x) - 1.37 + 6.87 * a,
    );
    const tone = new T.Color(
      a < 0.2 ? 0xdbbd84 : a < 0.33 ? 0xc39d68 : a < 0.45 ? 0x8ccfbd : 0x176979,
    );
    colors.push(...tone.toArray());
  }
  geom.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  const mesh = new T.Mesh(
    geom,
    new T.MeshStandardMaterial({ vertexColors: true }),
  );
  mesh.receiveShadow = true;
  root.add(mesh);
}
export function falls(root, curve) {
  const positions = [],
    colors = [];
  for (let j = 0; j < 31; j++)
    for (let i = 0; i <= 12; i++) {
      const z = -17 + j * 0.62,
        x = curve(z) + (i - 6) * 0.27;
      const h = 0.3 + 6.5 / (1 + Math.exp(1.9 * (z + 9)));
      positions.push(x, h, z);
      colors.push(0.14, 0.52, 0.67);
    }
  const geom = new T.BufferGeometry();
  geom.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geom.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const idx = [];
  for (let j = 0; j < 30; j++)
    for (let i = 0; i < 12; i++) {
      const k = j * 13 + i;
      idx.push(k, k + 13, k + 1, k + 1, k + 13, k + 14);
    }
  geom.setIndex(idx);
  geom.computeVertexNormals();
  const water = new T.Mesh(
    geom,
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
  root.add(water);
  const foam = new T.InstancedMesh(
    new T.IcosahedronGeometry(0.13, 0),
    new T.MeshBasicMaterial({ color: 0xe3f8ff }),
    180,
  );
  foam.frustumCulled = false;
  const mat = new T.Matrix4();
  root.add(foam);
  root.userData.cascade = (time) => {
    for (let i = 0; i < 180; i++) {
      const f = (time * 0.8 + i * 0.618) % 1,
        z = -11.5 + f * 5.6;
      mat.makeTranslation(
        curve(z) + Math.sin(i * 6.93) * 1.46,
        0.39 + 6.5 / (1 + Math.exp(1.9 * (z + 9))),
        z,
      );
      foam.setMatrixAt(i, mat);
    }
    foam.instanceMatrix.needsUpdate = true;
  };
}
