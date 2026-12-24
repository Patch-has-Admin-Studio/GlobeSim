import * as T from "./vendor/three.module.js";
export function foliage(pine, mobile = false) {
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
  const sides = mobile ? 4 : 6;
  for (let i = 0; i < (mobile ? 12 : pine ? 20 : 21); i++) {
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
    const size =
      (pine ? 0.23 - level * 0.14 : 0.19 + rand() * 0.09) * (mobile ? 1.16 : 1);
    const top = center.clone().add(new T.Vector3(0, size * 1.26, 0)),
      bottom = center.clone().add(new T.Vector3(0, -size * 0.65, 0));
    const ring = Array.from({ length: sides }, (_, j) =>
      center
        .clone()
        .add(
          new T.Vector3(
            Math.sin((j * Math.PI * 2) / sides) * size,
            (rand() - 0.6) * size,
            Math.cos((j * Math.PI * 2) / sides) * size,
          ),
        ),
    );
    for (let j = 0; j < sides; j++) {
      const a = ring[j],
        b = ring[(j + 1) % sides];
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
  for (let i = 0; i < (root.userData.mobile ? 5400 : 12000); i++) {
    const x = rand() * 42 - 21,
      z = rand() * 40 - 20;
    if (
      Math.hypot(x, z) < 6 ||
      z > shore(x) - 1.2 ||
      Math.abs(x - root.userData.river(z)) < 2.2 ||
      rand() > t.rain + 0.23
    )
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
  root.userData.effects.push((time) => {
    season.value = time;
    const { x: snow, y: autumn, z: summer } = root.userData.season.value;
    mat.color.setRGB(
      1 + 0.85 * autumn + snow,
      0.94 + summer * 0.2 + snow,
      0.8 - 0.24 * autumn + snow,
    );
  });
  patch.receiveShadow = true;
  root.add(patch);
  if (mountain) {
    for (let i = 0; i < 42; i++) {
      const x = i - 21,
        z = -17 - 3 * Math.sin(i * 0.63);
      const h = 6 + Math.cos(i * 0.44) * 2 + rand() * 3;
      if (Math.abs(x - root.userData.river(z)) < 5) continue;
      add("rock", x, h * 0.23, z, 5, h, 6, 0x746e67);
      if (h > 8) add("rock", x, h * 0.72, z, 3.8, 1.2, 4.4, 0xe5e9ef);
    }
  }
}
export function beach(root, shore) {
  const geom = new T.PlaneGeometry(
    480,
    10,
    root.userData.mobile ? 480 : 960,
    10,
  );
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
// A single ribbon follows the thalweg, including the real upstream and
// downstream elevations at the falls. Bank colors use the same strip.
export const ledge = (z) => 6.5 / (1 + Math.exp(1.9 * (z + 9)));
export function stream(root, curve, radius, shore, settled, cascade) {
  const positions = [],
    uv = [],
    indices = [];
  const count = root.userData.mobile ? 5 : 8;
  const cols = count * 2 + 1;
  let row = 0;
  for (
    let z = -radius;
    z <= radius;
    z += Math.abs(z + 9) < 9 && cascade ? 0.2 : root.userData.mobile ? 1.1 : 0.7
  ) {
    const x = curve(z);
    const top = cascade ? ledge(z) : 0;
    const y = (settled ? 0.113 : 0.329) + top;
    const span = settled ? 2.24 + 0.21 * Math.cos(z * 0.21) : 1.76;
    for (let k = -count; k <= count; k++) {
      const u = k / count;
      positions.push(x + u * span, y, z);
      uv.push(u, z - top * 0.61);
      if (row && k > -count) {
        const i = positions.length / 3 - 1;
        indices.push(i - cols - 1, i - 1, i - cols, i - cols, i - 1, i);
      }
    }
    row++;
    if (z > shore(x) + 3) break;
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34 });
  const clock = { value: 0 };
  mat.onBeforeCompile = (s) => {
    s.uniforms.flowTime = clock;
    s.uniforms.localSeason = root.userData.season;
    s.uniforms.banks = { value: settled ? 1 : 0 };
    s.vertexShader =
      "varying vec2 flowUV;varying float slope;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nflowUV=uv;slope=1.-normal.y;",
      );
    s.fragmentShader =
      "varying vec2 flowUV;varying float slope;uniform float flowTime,banks;uniform vec4 localSeason;\n" +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float bank=abs(flowUV.x);
float flow=flowUV.y-flowTime*1.24;
float glint=.5+.5*sin(flow*7.+sin(flowUV.x*12.+flow*3.));
float ripples=.5+.5*cos(flow*15.+flowUV.x*26.+glint*3.);
float fade=1.-smoothstep(.04,.4,length(fwidth(flowUV)));
vec3 fresh=mix(vec3(.023,.20,.245),vec3(.13,.43,.42),smoothstep(.32,.92,bank));
fresh+=vec3(.093,.13,.11)*fade*glint*ripples;
float foam=max(slope*1.9,.54*smoothstep(.54,.79,bank));
fresh=mix(fresh,vec3(.73,.91,.98),clamp(foam*(.55+.43*glint),0.,1.));
fresh=mix(fresh,vec3(.54,.733,.84),localSeason.x*.81);
diffuseColor.rgb=mix(fresh,vec3(.45,.38,.215),banks*smoothstep(.7,.96,bank));
`,
      );
  };
  const water = new T.Mesh(g, mat);
  water.receiveShadow = true;
  root.add(water);
  root.userData.effects.push((time) => {
    clock.value = time;
  });
  if (!cascade) return;
  const drops = root.userData.mobile ? 72 : 154;
  const foam = new T.InstancedMesh(
    new T.IcosahedronGeometry(0.12, 0),
    new T.MeshBasicMaterial({
      color: 0xe3f8ff,
      transparent: true,
      opacity: 0.67,
      depthWrite: false,
    }),
    drops,
  );
  foam.frustumCulled = false;
  const transform = new T.Matrix4();
  root.add(foam);
  root.userData.cascade = (time) => {
    for (let i = 0; i < drops; i++) {
      const f = (time * 0.87 + i * 0.618) % 1;
      const spray = i % 3 === 0;
      const z = spray ? -6.94 + 2 * f : -11.28 + f * 4.85;
      const y =
        0.37 +
        ledge(z) +
        (spray ? Math.sin(f * Math.PI) * (0.63 + 0.31 * Math.sin(i)) : 0);
      const r = spray ? 0.7 + f * 1.7 : 0.57;
      transform
        .makeScale(r, spray ? r : r * 2.8, r)
        .setPosition(
          curve(z) + Math.sin(i * 6.93) * (spray ? 1.88 : 1.45),
          y,
          z,
        );
      foam.setMatrixAt(i, transform);
    }
    foam.instanceMatrix.needsUpdate = true;
  };
}
