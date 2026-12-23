import * as T from "./vendor/three.module.js";

// This is an atlas, with distances compressed to keep each destination legible.
const places = [
  [-4.35, -0.2, 0],
  [-0.1, 2.7, 0],
  [3.8, -1.45, 0],
  [5.65, 3.45, 0],
];
const colors = [0x78dcfa, 0xeee5d4, 0xff9a60, 0xc7b1f4];
export function solarView(renderer, world, select) {
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-10, 10, 6, -6, 0.05, 300);
  scene.background = new T.Color(0x040b18);
  const sun = new T.DirectionalLight(0xffeedb, 3);
  sun.position.set(-7, 9, 4);
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, {
    left: -7,
    right: 7,
    top: 7,
    bottom: -7,
    near: 0.2,
    far: 25,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.012;
  sun.shadow.bias = -0.00035;
  scene.add(sun, new T.HemisphereLight(0x97c7ff, 0x766b82, 0.72));
  const root = new T.Group();
  scene.add(root);
  const v = new T.Vector3();
  let seed = 18271,
    base = null;
  const rnd = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const stars = [];
  for (let i = 0; i < 4800; i++)
    stars.push(rnd() * 62 - 31, rnd() * 42 - 21, -18 - rnd() * 18);
  scene.add(
    new T.Points(
      new T.BufferGeometry().setAttribute(
        "position",
        new T.Float32BufferAttribute(stars, 3),
      ),
      new T.PointsMaterial({
        size: 1.25,
        sizeAttenuation: false,
        color: 0xb1cde5,
      }),
    ),
  );
  const labels = document.createElement("div");
  labels.id = "celestial";
  document.body.append(labels);
  const targets = places.map((pos, d) => {
    const el = document.createElement("button");
    el.onclick = () => select(d);
    labels.append(el);
    return el;
  });
  const materials = new Map();
  function material(color, lit = false) {
    const key = color + ":" + lit;
    if (!materials.has(key))
      materials.set(
        key,
        lit
          ? new T.MeshBasicMaterial({ color })
          : new T.MeshStandardMaterial({ color, roughness: 0.75 }),
      );
    return materials.get(key);
  }
  const cube = new T.BoxGeometry(),
    cyl = new T.CylinderGeometry(1, 1, 1, 16),
    ball = new T.SphereGeometry(1, 24, 16),
    stone = new T.DodecahedronGeometry();
  function add(group, geo, mat, x, y, z, a = 1, b = 1, c = 1) {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(a, b, c);
    if (group === base) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    group.add(m);
    return m;
  }
  function box(group, color, x, y, z, a, b, c, lit = false) {
    return add(group, cube, material(color, lit), x, y, z, a, b, c);
  }
  const planetary = [];
  function planet(d) {
    const geom = new T.IcosahedronGeometry(1, d === 3 ? 2 : 52),
      attr = geom.attributes.position,
      shade = [],
      paint = new T.Color();
    for (let i = 0; i < attr.count; i++) {
      const x = attr.getX(i),
        y = attr.getY(i),
        z = attr.getZ(i);
      const noise =
        Math.sin(7 * x + 2 * Math.sin(z * 3)) * Math.cos(6 * y + x * 4) +
        0.38 * Math.sin(z * 17 - y * 5) +
        0.25 * Math.cos(13 * x - 19 * y) +
        0.13 * Math.sin(35 * y + 28 * z);
      const r = 1 + noise * (d === 3 ? 0.097 : 0.009);
      attr.setXYZ(i, x * r, y * r, z * r);
      paint.set(
        d === 1
          ? noise > 0.28
            ? 0xd2cfc4
            : 0x9b9eaa
          : d === 2
            ? noise > 0.1
              ? 0xe28955
              : 0xbd5534
            : 0x93867e,
      );
      if (d === 2 && Math.abs(y) > 0.91) paint.set(0xe3cabb);
      paint.multiplyScalar(0.84 + 0.18 * noise);
      shade.push(paint.r, paint.g, paint.b);
    }
    geom.setAttribute("color", new T.Float32BufferAttribute(shade, 3));
    geom.computeVertexNormals();
    return geom;
  }
  const earth = new T.BufferGeometry(),
    coords = [],
    paints = [],
    col = new T.Color();
  for (const [x, y, z, h, r, trees] of world.points) {
    const s = 1 + Math.max(0, h) / 480000;
    coords.push(x * s, y * s, z * s);
    col.set(
      Math.abs(y) > 0.91 || h > 3250
        ? 0xeaf5f8
        : h < 0
          ? h < -750
            ? 0x155187
            : 0x208cba
          : h > 1750
            ? 0x9b8c75
            : r < 30
              ? 0xdbac67
              : trees > 45
                ? 0x3f8962
                : 0x89aa62,
    );
    paints.push(col.r, col.g, col.b);
  }
  earth.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
  earth.setAttribute("color", new T.Float32BufferAttribute(paints, 3));
  earth.setIndex(world.faces.flat());
  earth.computeVertexNormals();
  const overview = new T.Group();
  root.add(overview);
  const bodies = places.map(([x, y, z], d) => {
    const size = [2.35, 0.91, 1.66, 0.69][d];
    const m = add(
      overview,
      d ? planet(d) : earth,
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        flatShading: d === 3,
      }),
      x,
      y,
      z,
      size,
      size,
      size,
    );
    planetary.push(m);
    if (d === 0 || d === 2) {
      const halo = add(
        overview,
        ball,
        new T.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
          uniforms: { color: { value: new T.Color(colors[d]) } },
          vertexShader:
            "varying float rim;void main(){rim=pow(1.-abs((normalMatrix*normal).z/length(normalMatrix*normal)),3.0);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
          fragmentShader:
            "uniform vec3 color;varying float rim;void main(){gl_FragColor=vec4(color,rim*.72);}",
        }),
        x,
        y,
        z,
        size * 1.024,
        size * 1.024,
        size * 1.024,
      );
    }
    return m;
  });
  for (let i = 0; i < 82; i++) {
    const x = 1 + rnd() * 10,
      y = 2.8 + 0.13 * x + rnd() * 1.5;
    const a = 0.03 + rnd() ** 3 * 0.15;
    add(
      overview,
      stone,
      material(0x877c76),
      x,
      y,
      -1,
      a,
      a * 0.7,
      a * 0.87,
    ).rotation.set(i, i * 0.73, 0);
  }
  function ellipse(r, tilt) {
    const pts = Array.from({ length: 128 }, (_, i) => {
      const f = (i * Math.PI) / 64;
      return new T.Vector3(Math.cos(f) * r, Math.sin(f) * r, 0);
    });
    const line = new T.LineLoop(
      new T.BufferGeometry().setFromPoints(pts),
      new T.LineBasicMaterial({
        color: 0x5f99b7,
        transparent: true,
        opacity: 0.42,
      }),
    );
    line.position.copy(bodies[0].position);
    line.rotation.set(tilt, 0, 0.36, "ZXY");
    overview.add(line);
    return line;
  }
  const path = ellipse(3.18, 1.11);
  const station = add(
    path,
    cube,
    material(0xffffff, true),
    0,
    0,
    0,
    0.15,
    0.15,
    0.15,
  );
  for (const sign of [-1, 1])
    box(station, 0x659dfa, sign * 1.77, 0, 0, 1.86, 0.85, 0.34, true);
  const lines = places.slice(1).map(([x, y, z], i) => {
    const curve = new T.QuadraticBezierCurve3(
      new T.Vector3(-4.35, -0.2, 0),
      new T.Vector3(x * 0.53 - 2, y + 1.85, 4),
      new T.Vector3(x, y, z),
    );
    const trail = new T.Line(
      new T.BufferGeometry().setFromPoints(curve.getPoints(84)),
      new T.LineDashedMaterial({
        color: colors[i + 1],
        dashSize: 0.14,
        gapSize: 0.12,
        transparent: true,
        opacity: 0.65,
      }),
    );
    trail.computeLineDistances();
    overview.add(trail);
    const dot = add(
      overview,
      ball,
      material(colors[i + 1], true),
      0,
      0,
      0,
      0.075,
      0.075,
      0.075,
    );
    return { trail, curve, dot };
  });
  let current = "",
    outpost = null,
    yaw = 0,
    zoom = 1;
  const deck = new T.Group();
  root.add(deck);
  function build(post) {
    deck.clear();
    outpost = post;
    if (!post) return;
    seed = 149 + post.home * 103 + post.dest * 721;
    const d = post.dest,
      occupied = post.n > 0,
      tint = occupied ? colors[d] : 0x756a67;
    const white = occupied ? 0xd6dae2 : 0x847f78;
    base = new T.Group();
    deck.add(base);
    if (d === 0) {
      for (const sign of [-1, 1]) {
        box(base, white, sign * 2, 0, 0, 4, 0.17, 0.23);
        for (let i = 0; i < 5; i++) {
          const x = sign * (2.5 + 0.55 * i);
          box(base, 0x244c9a, x, 0, 0, 0.5, 0.1, 3.9);
          for (let j = -3; j <= 3; j++)
            box(base, 0x78a4d6, x, 0.06, j * 0.56, 0.49, 0.016, 0.023);
        }
        add(
          base,
          cyl,
          material(white),
          0,
          0,
          sign * 1.35,
          0.65,
          2.7,
          0.65,
        ).rotation.x = Math.PI / 2;
        add(
          base,
          ball,
          material(0x699ab3),
          0,
          0,
          sign * 2.69,
          0.55,
          0.42,
          0.28,
        );
      }
      add(base, cyl, material(tint), 0, 0, 0, 1.22, 1.25, 1.22);
      add(base, cyl, material(white), 0, 0.72, 0, 1, 0.2, 1);
      add(base, ball, material(0x406680), 0, 0.79, 0, 0.81, 0.48, 0.81);
      for (let n = -2; n <= 2; n++) {
        box(
          base,
          white,
          n * 0.19,
          1.32,
          0,
          0.038,
          1.42 - 0.12 * Math.abs(n),
          0.038,
        );
        box(
          base,
          tint,
          n * 0.19,
          2.03 - 0.06 * Math.abs(n),
          0,
          0.065,
          0.06,
          0.065,
          true,
        );
      }
      const modules = occupied ? Math.max(3, Math.round(post.n / 24)) : 2;
      for (let i = 0; i < modules; i++) {
        const a = (2 * Math.PI * i) / modules;
        const x = 1.74 * Math.cos(a),
          z = 1.74 * Math.sin(a);
        add(base, cyl, material(white), x, 0, z, 0.28, 1.12, 0.28);
        add(base, cyl, material(0x48566d), x, 0.59, z, 0.21, 0.11, 0.21);
        add(base, cyl, material(0x343e52), x, -0.22, z, 0.285, 0.12, 0.285);
        box(base, white, x / 2, 0, z / 2, 0.24, 0.27, 1.74).rotation.y =
          Math.PI / 2 - a;
        add(
          base,
          cyl,
          material(tint, occupied),
          x,
          0.32,
          z,
          0.285,
          0.12,
          0.285,
        );
      }
    } else {
      const soil = [0, 0x9f9d9d, 0xb05f40, 0x756b60][d];
      add(base, cyl, material(soil), 0, -0.56, 0, 5.6, 1.05, 5.6);
      for (let i = 0; i < 66; i++) {
        const a = (i * 6.28) / 66,
          r = 4.7 + rnd() * 0.85,
          s = 0.24 + rnd() * 0.84;
        add(
          base,
          stone,
          material(soil),
          Math.cos(a) * r,
          -0.27,
          Math.sin(a) * r,
          s,
          s * rnd() * 1.5,
          s,
        );
      }
      for (let i = 0; i < 78; i++) {
        const angle = rnd() * 6.28,
          r = 3.75 + rnd() * 0.98,
          size = 0.04 + rnd() * 0.13;
        add(
          base,
          stone,
          material(soil),
          Math.cos(angle) * r,
          0,
          Math.sin(angle) * r,
          size,
          size * 0.8,
          size,
        );
      }
      const n = occupied ? 3 + Math.round((10 * post.n) / post.capacity) : 2;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4,
          r = 0.96 * Math.sqrt(i),
          x = Math.sin(a) * r,
          z = Math.cos(a) * r;
        if (r)
          box(base, white, x / 2, 0.12, z / 2, 0.28, 0.23, r).rotation.y = a;
        add(base, cyl, material(white), x, 0.27, z, 0.62, 0.54, 0.62);
        add(base, cyl, material(0x293443), x, 0.37, z, 0.64, 0.19, 0.64);
        for (let j = 0; j < 10; j++) {
          const b = (j * Math.PI) / 5;
          box(
            base,
            tint,
            x + 0.639 * Math.sin(b),
            0.38,
            z + 0.639 * Math.cos(b),
            0.24,
            0.105,
            0.027,
            occupied,
          ).rotation.y = b;
        }
        add(base, cyl, material(white), x, 0.55, z, 0.65, 0.065, 0.65);
        add(base, cyl, material(white), x, 0.97, z, 0.17, 0.06, 0.17);
        add(
          base,
          ball,
          material(i % 3 ? 0x4a8394 : 0x609e77),
          x,
          0.55,
          z,
          0.6,
          0.44,
          0.6,
        );
      }
      for (let side of [-1, 1]) {
        const x = side * 2.61;
        add(base, cyl, material(white), x, 1.1, -2.66, 0.04, 2.26, 0.04);
        box(base, tint, x, 2.24, -2.66, 0.12, 0.1, 0.12, true);
        for (let m = 0; m < 3; m++)
          box(base, 0x344054, x, 0.86 + 0.4 * m, -2.66, 0.24, 0.09, 0.24);
      }
      for (let i = -3; i <= 3; i++) {
        for (let j = -2; j <= 2; j++)
          box(
            base,
            0x8badde,
            i * 0.79,
            0.618 - j * 0.05,
            3.15 + j * 0.2,
            0.7,
            0.015,
            0.012,
          );
        box(base, 0x838489, i * 0.79, 0.26, 3.15, 0.08, 0.58, 0.08);
        box(base, 0x214680, i * 0.79, 0.57, 3.15, 0.72, 0.07, 1.12).rotation.x =
          0.25;
      }
      for (let i = 0; i < 3; i++) {
        add(
          base,
          cyl,
          material(white),
          -3.55,
          0.7,
          i * 0.76 - 1,
          0.34,
          1.4,
          0.34,
        );
        add(
          base,
          cyl,
          material(0xf49852),
          -3.55,
          1.1,
          i * 0.76 - 1,
          0.36,
          0.18,
          0.36,
        );
      }
      box(base, white, 3.42, 1.24, 0, 0.11, 2.48, 0.11);
      add(
        base,
        ball,
        material(white),
        3.42,
        2.41,
        0,
        0.67,
        0.14,
        0.67,
      ).rotation.z = -0.58;
      add(base, ball, material(tint, true), 3.42, 2.69, 0, 0.1, 0.1, 0.1);
    }
  }
  let data,
    selected = -1;
  function update(space, post, dest) {
    data = space;
    selected = dest;
    const k = post ? [post.home, post.dest, post.n, post.year].join("-") : "";
    if (k !== current) {
      const samePlace =
        post &&
        outpost &&
        post.dest === outpost.dest &&
        post.home === outpost.home;
      current = k;
      build(post);
      if (!samePlace) {
        yaw = 0;
        zoom = 1;
      }
    }
    overview.visible = !post;
    deck.visible = !!post;
    labels.hidden = !!post;
    targets.forEach((el, i) => {
      const n = space.posts
        .filter((p) => p.dest === i)
        .reduce((a, p) => a + p.n, 0);
      el.innerHTML =
        "<small>" +
        space.names[i] +
        "</small>" +
        n.toLocaleString() +
        " people";
      el.classList.toggle("active", i === dest);
    });
  }
  function render(ms) {
    const time = ms / 1000,
      side = document.getElementById("drawer").getBoundingClientRect();
    const width = innerWidth > 850 ? side.left : innerWidth;
    const bottom = innerWidth > 850 ? innerHeight - 82 : side.top;
    const pp = Math.min(width / 17, Math.max(160, bottom - 80) / 12) * zoom;
    camera.left = -width / 2 / pp;
    camera.right = (innerWidth - width / 2) / pp;
    camera.top = (bottom + 80) / 2 / pp;
    camera.bottom = camera.top - innerHeight / pp;
    camera.position.z = 35;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    if (outpost) {
      base.rotation.set(0.61, yaw + time * 0.045, 0, "XYZ");
    } else {
      station.position.set(
        Math.cos(time * 0.24) * 3.18,
        Math.sin(time * 0.24) * 3.18,
        0,
      );
      station.visible = data.launches > 0;
      bodies.forEach((m, d) => {
        m.rotation.y = time * 0.045 + d * 1.6 + yaw;
        v.copy(m.position);
        v.y -= [2.85, 1.35, 2.13, 1.07][d];
        v.project(camera);
        const el = targets[d];
        el.style.left = ((1 + v.x) * innerWidth) / 2 + "px";
        el.style.top = ((1 - v.y) * innerHeight) / 2 + "px";
      });
      lines.forEach(({ dot, trail, curve }, j) => {
        const flight = data.flights.find((f) => f.dest === j + 1);
        dot.visible = !!flight;
        trail.visible =
          !!flight || data.posts.some((p) => p.dest === j + 1 && p.n);
        if (flight)
          dot.position.copy(
            curve.getPoint(
              Math.min(
                0.99,
                (data.year - flight.sent + 0.5) / (flight.due - flight.sent),
              ),
            ),
          );
      });
    }
    sun.castShadow = !!outpost;
    if (outpost) renderer.shadowMap.autoUpdate = true;
    renderer.render(scene, camera);
  }
  return {
    render,
    update,
    pan(dx) {
      yaw += dx * 0.01;
    },
    zoom(f) {
      zoom = Math.min(2, Math.max(0.72, zoom / f));
    },
    dispose() {
      labels.remove();
      sun.shadow.dispose();
      const geo = new Set([cube, cyl, ball, stone]),
        mats = new Set(materials.values());
      scene.traverse((o) => {
        if (o.geometry) geo.add(o.geometry);
        if (o.material) mats.add(o.material);
      });
      geo.forEach((o) => o.dispose());
      mats.forEach((o) => o.dispose());
    },
  };
}
