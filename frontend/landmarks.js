import * as T from "./vendor/three.module.js";

const monuments = [
  "Beacon of the capital",
  "Hall of the sun",
  "Twin gates",
  "Terraced pavilion",
  "The great obelisk",
  "Belfry of the assembly",
];

// All dimensions are relative to the public square. Keep each approach open.
export function monument(root, x, z, add, profile, realm) {
  const symbol = realm.symbol ?? 0;
  const [primary, light, accent] = realm.colors;
  const stone = profile.wall;
  const gold = 0xe9b958,
    dark = 0x243045;
  const scale = 0.74 + 0.1 * profile.level;
  function part(type, u, y, v, w, h, d, col, yaw = 0, roll = 0) {
    add(
      type,
      x + u * scale,
      0.1 + y * scale,
      z + v * scale,
      w * scale,
      h * scale,
      d * scale,
      col,
      yaw,
      roll,
    );
  }
  const box = (...args) => part("box", ...args);
  root.userData.monument = { x, z, name: monuments[symbol] };
  for (let j = 0; j < 4; j++) {
    const width = 4.9 - j * 0.45;
    part(
      "octagon",
      0,
      0.1 + j * 0.19,
      0,
      width,
      0.19,
      width,
      j === 2 ? accent : stone,
    );
  }
  if (symbol === 0) {
    for (let j = 0; j < 4; j++) {
      const r = 2.45 - j * 0.33,
        y = 0.76 + j * 1.33;
      part("octagon", 0, y + 0.6, 0, r, 1.21, r, j % 2 ? primary : stone);
      part("octagon", 0, y + 1.21, 0, r + 0.28, 0.22, r + 0.28, accent);
    }
    part("round", 0, 6.47, 0, 1.18, 0.93, 1.18, gold);
    part("thatch", 0, 7.31, 0, 1.81, 0.9, 1.81, primary);
  } else if (symbol === 1) {
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6;
      part(
        "round",
        Math.sin(angle) * 1.46,
        2,
        Math.cos(angle) * 1.46,
        0.25,
        2.54,
        0.25,
        light,
      );
    }
    part("round", 0, 3.32, 0, 3.88, 0.32, 3.88, primary);
    part("dome", 0, 4.32, 0, 3.49, 1.75, 3.49, accent);
    part("round", 0, 5.45, 0, 0.13, 0.71, 0.13, gold);
    part("rock", 0, 5.88, 0, 0.57, 0.57, 0.57, gold);
  } else if (symbol === 2) {
    for (const s of [-1, 1]) {
      box(s * 1.21, 2.91, 0, 0.79, 4.33, 1.37, stone);
      box(s * 1.21, 2.87, 0.707, 0.28, 4, 0.08, primary);
      box(s * 1.21, 4.92, 0, 1.14, 0.37, 1.72, accent);
      part("cone", s * 1.21, 5.47, 0, 1.23, 0.81, 1.84, primary);
    }
    box(0, 4.29, 0, 4.32, 0.51, 1.48, light);
    box(0, 4.31, 0.786, 0.71, 0.71, 0.12, gold, 0, Math.PI / 4);
  } else if (symbol === 3) {
    for (let j = 0; j < 4; j++) {
      const y = 0.73 + j * 1.37,
        r = 3.52 - j * 0.6;
      box(0, y + 0.54, 0, r * 0.62, 1.07, r * 0.62, primary);
      for (const side of [-1, 1])
        box(side * r * 0.21, y + 0.53, r * 0.313, 0.21, 0.55, 0.057, light);
      part(
        "sweep",
        0,
        y + 1.23,
        0,
        r,
        0.83,
        r,
        accent,
        ((j % 2) * Math.PI) / 2,
      );
    }
  } else if (symbol === 4) {
    for (let j = 0; j < 7; j++) {
      const width = 1.66 - 0.139 * j;
      box(0, 1.26 + j, 0, width, 1.02, width, stone);
      box(
        0,
        1.23 + j,
        width * 0.51,
        0.19,
        0.93,
        0.048,
        j % 2 ? primary : accent,
      );
    }
    part("cone", 0, 8.38, 0, 0.84, 1.28, 0.84, gold);
  } else {
    box(0, 3, 0, 2.26, 4.53, 2.26, stone);
    for (let j = 0; j < 4; j++) {
      const a = j * Math.PI * 0.5,
        u = Math.sin(a),
        v = Math.cos(a);
      box(u * 1.14, 3.84, v * 1.14, 1.86, 1.86, 0.08, primary, a);
      box(u * 1.19, 3.84, v * 1.19, 1.18, 1.18, 0.08, light, a, Math.PI / 4);
      box(u * 1.24, 4, v * 1.24, 0.1, 1, 0.08, dark, a, 0.46);
    }
    box(0, 5.34, 0, 2.65, 0.33, 2.65, accent);
    part("cone", 0, 6.58, 0, 2.78, 2.28, 2.78, primary);
  }
}

// The cloth shares its palette and hoist with the national flag in the UI.
// Deform the small mesh on the CPU so its shadow and picking shape stay aligned.
export function flag(root, realm, seat, capital, add) {
  if (realm?.colors?.length !== 3 || !seat) return;
  seat.seat = true;
  const { x, z, height } = seat;
  const scale = capital ? (root.userData.region.camp ? 1.06 : 1.39) : 0.93;
  const pole = height + 1.89 * scale;
  add("round", x, pole * 0.5, z, 0.077, pole, 0.077, 0x483e32);
  add("rock", x, pole + 0.02, z, 0.16, 0.19, 0.16, 0xecba59);
  const geom = new T.PlaneGeometry(1, 1, 18, 10);
  const { position, uv } = geom.attributes;
  const palette = realm.colors.map((color) => new T.Color(color));
  const cloth = new T.MeshStandardMaterial({ side: T.DoubleSide });
  cloth.onBeforeCompile = (s) => {
    s.uniforms.bands = { value: palette };
    s.uniforms.diamond = { value: realm.symbol % 2 === 1 };
    s.vertexShader =
      "varying vec2 clothUV;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nclothUV=vec2(uv.x,1.-uv.y);",
      );
    s.fragmentShader =
      "varying vec2 clothUV;uniform vec3 bands[3];uniform bool diamond;\n" +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
vec2 square=clothUV*vec2(1.8,1.);
vec2 r=abs(square-.3);
vec3 stripe=clothUV.y<.333?bands[0]:clothUV.y<.667?bands[1]:bands[2];
float mark=diamond?r.x+r.y-.226:length(r)-.18;
vec3 canton=mix(bands[1],bands[2],smoothstep(-.007,.007,mark));
diffuseColor.rgb=max(square.x,square.y)<.6?canton:stripe;
`,
      );
  };
  const mesh = new T.Mesh(geom, cloth);
  mesh.position.set(x, pole - 0.098, z);
  mesh.scale.setScalar(scale);
  mesh.castShadow = true;
  root.userData.flag = mesh;
  root.add(mesh);
  const wave = (time) => {
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i),
        v = 1 - uv.getY(i);
      const ripple = Math.sin(8 * u - time * 3.4 + v * 0.67);
      position.setXYZ(
        i,
        u * (1.67 + 0.08 * ripple),
        -0.92 * v + u * (0.085 * ripple - 0.09),
        u * (0.19 * ripple + 0.19 * Math.sin(time * 0.65)) + 0.17 * v,
      );
    }
    position.needsUpdate = true;
    geom.computeVertexNormals();
  };
  wave(0);
  root.userData.effects.push(wave);
}
