import * as T from "./vendor/three.module.js";

export const siteNames = {
  timber: "Logging camp",
  ore: "Ore mine",
  farm: "Fields",
  fish: "Fishing harbor",
  salt: "Salt pans",
  steel: "Foundry",
  storage: "Freight depot",
  market: "Market square",
  shipyard: "Shipyard",
};
// Site selection and the ground renderer share the same local resource patches.
export function parcels(c, d, extent) {
  if (!c?.n || !d.life) return {};
  const m = d.life.town,
    t = d.tile,
    early = d.city.district.level === 0,
    coast = d.zone === "Coast";
  const sites = {},
    edge = early ? 10 : extent + 6;
  const west = t.river ? 1 : -1;
  const canopy = d.ecosystem.populations[0].biomass;
  const ridge = Math.abs(Math.sin(c.tile * 15.75));
  const woodland = west * edge;
  if (canopy > 0.015)
    sites.timber = {
      x: woodland,
      z: early ? -2 : -6 - Math.round((ridge * (extent - 12)) / 12) * 12,
      r: 4.4,
    };
  if (t.ore > 0 || m.depleted)
    sites.ore = {
      x: early ? 4 : Math.round(((ridge - 0.5) * extent) / 12) * 12,
      z: -edge,
      r: 4.6,
    };
  if (d.city.district.counts[4] && !early)
    sites.farm = { x: t.river ? -extent + 1 : -west * edge, z: 6, r: 5.8 };
  if (coast) {
    const z = early ? 10.85 : extent + 28;
    sites.fish = { x: 0, z, r: 5.4 };
    if (!early) {
      sites.salt = { x: 10, z: z - 4, r: 4.5 };
      if (c.work[5]) sites.shipyard = { x: -11, z: z - 1, r: 4.8 };
    }
  }
  return sites;
}
export function reserved(sites, x, z, margin = 0) {
  return Object.values(sites).some(
    (p) => Math.abs(x - p.x) < p.r + margin && Math.abs(z - p.z) < p.r + margin,
  );
}
export function buildIndustry(root, c, d, extent, box, add) {
  const sites = root.userData.sites,
    m = d.life.town,
    early = d.city.district.level === 0,
    modern = c.era >= 7;
  const wood = 0x865333,
    pale = 0xd4ad77,
    iron = 0x454e59,
    gold = 0xebb44e,
    rust = 0x984732;
  const shed = (x, z, w, depth, color) => {
    box(x, 0.69, z, w, 1.32, depth, wood);
    add("gable", x, 1.72, z, w * 1.14, 0.79, depth * 1.16, color);
    box(x, 0.54, z + depth / 2, w * 0.49, 1.04, 0.07, 0x392b21);
    for (const s of [-1, 1])
      box(x + s * w * 0.39, 0.77, z + depth / 2, 0.28, 0.34, 0.08, 0xffd279);
  };
  const sitesList = root.userData.lots;
  for (const [key, k] of [
    ["steel", 2],
    ["storage", 7],
    ["market", 6],
    ["farm", 4],
  ]) {
    const lot = sitesList.find((l) => l.k === k && !l.ruin);
    if (lot && !sites[key])
      sites[key] = {
        x: lot.x,
        z: lot.z,
        r: 1.65,
        angle: lot.angle,
        inside: true,
      };
  }
  for (const [key, p] of Object.entries(sites)) {
    if (p.inside) continue;
    const { x, z } = p;
    const road = modern ? 0x626569 : 0xa1835f;
    if (key === "fish" || key === "salt" || key === "shipyard") {
      const start = early ? 7 : extent - 6;
      box(
        x,
        0.125,
        (z - 2 + start) / 2,
        early ? 0.79 : 1.46,
        0.11,
        z - 2 - start,
        road,
      );
    } else if (key === "ore") {
      const end = early ? -5 : -extent + 6;
      box(x, 0.105, (z + end) / 2, 1.25, 0.12, end - z, road);
    } else {
      const end = Math.sign(x) * (early ? 6 : extent - 6);
      box((x + end) * 0.5, 0.11, z, Math.abs(x - end), 0.14, 1.27, road);
    }
  }
  if (sites.timber) {
    const { x, z } = sites.timber;
    box(x, 0.09, z, 5.6, 0.16, 4.1, 0x9a8056);
    const count = Math.ceil(d.tile.forest * 46) + 10;
    for (let i = 0; i < count; i++) {
      const a = i * 2.399,
        r = 3.4 + 1.9 * Math.sin(i * 151) ** 2;
      const px = x + r * Math.cos(a),
        pz = z + r * Math.sin(a);
      if (
        pz > z + 2.25 ||
        (Math.abs(pz - z) < 0.83 && Math.abs(px) < Math.abs(x))
      )
        continue;
      const h = 2.2 + 1.6 * Math.sin(i * 14.7) ** 2;
      add("round", px, h * 0.25, pz, 0.23, h * 0.5, 0.23, wood);
      add(
        i % 3 ? "pine" : "broad",
        px,
        h * 0.68,
        pz,
        h * 0.59,
        h * 0.79,
        h * 0.59,
        i % 2 ? 0x325a37 : 0x547240,
      );
    }
    // Continue the tree line beyond the cut, leaving the road and work pad clear.
    for (let i = 0; i < Math.floor(190 * d.tile.forest); i++) {
      const a = ((i * 1.618) % 1) * 24 - 12,
        b = -((i * 2.383) % 1) * 13 - 3;
      if (Math.sign(x) * a < -4 || Math.hypot(a, b) < 5) continue;
      const h = 1.74 + Math.cos(i * 5.61) ** 2 * 2.2;
      add("round", x + a, h * 0.26, z + b, 0.17, h * 0.52, 0.17, wood);
      add(
        i % 4 ? "pine" : "broad",
        x + a,
        h * 0.66,
        z + b,
        h * 0.56,
        h * 0.85,
        h * 0.56,
        i % 2 ? 0x395b32 : 0x466837,
      );
    }
    if (!early) shed(x - 1.04, z - 0.82, 2.12, 1.64, 0x803b32);
    else {
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          box(
            x - 1.18 + a * 0.72,
            0.68,
            z - 0.61 + b * 0.54,
            0.09,
            1.19,
            0.09,
            wood,
          );
      add("gable", x - 1.18, 1.52, z - 0.61, 1.85, 0.59, 1.57, 0xac7c42);
      box(x - 1.18, 0.45, z - 0.61, 1.37, 0.52, 0.67, wood);
    }
    for (let j = 0; j < (early ? 3 : 8); j++) {
      const u = x + 1.21,
        v = z - 0.92 + (j % 4) * 0.36,
        y = 0.35 + Math.floor(j / 4) * 0.32;
      add("round", u, y, v, 0.36, 1.95, 0.36, wood, 0, Math.PI / 2);
      for (const sign of [-1, 1])
        add(
          "round",
          u + sign * 0.98,
          y,
          v,
          0.31,
          0.035,
          0.31,
          pale,
          0,
          Math.PI / 2,
        );
    }
    for (let i = -2; i <= 2; i++)
      add(
        "round",
        x + i,
        0.31,
        z + 1.36 + Math.sin(i) * 0.3,
        0.37,
        0.32,
        0.37,
        pale,
      );
    if (modern) {
      box(x + 0.6, 1.18, z - 1.52, 0.19, 2.1, 0.18, gold);
      box(x + 1.38, 2.26, z - 1.52, 2.05, 0.17, 0.2, gold);
      box(x + 2.19, 1.54, z - 1.52, 0.04, 1.47, 0.04, iron);
    }
  }
  if (sites.ore) {
    const { x, z } = sites.ore;
    for (let i = 0; i < 13; i++) {
      const a = i * 0.26;
      add(
        "rock",
        x + Math.cos(a) * 3.8,
        0.53,
        z - Math.sin(a) * 3.5,
        2,
        1.8 + (i % 4) * 0.55,
        1.77,
        i % 3 ? 0x79746b : 0x9c6044,
      );
    }
    for (let i = 0; i < 5; i++)
      add(
        "round",
        x,
        0.11 + i * 0.12,
        z,
        5.7 - i * 0.88,
        0.175,
        5.1 - i * 0.81,
        i === 4 ? 0x2d2621 : i % 2 ? 0xae815c : 0x796354,
      );
    if (!early && !m.depleted) {
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          box(x + a * 0.73, 2, z + b * 0.57, 0.135, 4, 0.135, iron);
      for (let j = 0; j < 6; j++)
        box(x, 0.91 + j * 0.54, z + 0.55, 1.58, 0.095, 0.1, gold);
      box(x, 4, z, 2, 0.23, 1.8, iron);
      box(x + 1, 3.67, z, 2.5, 0.15, 0.23, gold);
      box(x + 2, 2.32, z, 0.043, 2.67, 0.043, iron);
      box(x + 2, 0.91, z, 0.69, 0.53, 0.69, gold);
    }
    for (const s of [-1, 1])
      box(x + s * 0.48, 0.24, z + 3.9, 0.08, 0.14, 4.32, iron);
    box(x, 0.52, z + 3.02, 1.22, 0.49, 1.03, m.depleted ? rust : gold);
    if (!m.depleted) add("rock", x, 0.81, z + 3.02, 0.81, 0.49, 0.91, 0x41434a);
  }
  if (sites.farm && !sites.farm.inside) {
    const { x, z } = sites.farm;
    const wet = d.tile.river || d.tile.rain > 0.58;
    box(x, 0.17, z, 8.41, 0.21, 7.25, 0x805736);
    for (let i = -6; i <= 6; i++)
      box(
        x + i * 0.61,
        0.33,
        z,
        0.41,
        0.23,
        6.92,
        i % 2 === 0 ? 0xc9a247 : wet ? 0x739238 : 0xaaa14b,
      );
    if (wet) box(x - 3.96, 0.32, z, 0.33, 0.12, 7.3, 0x438e92);
    shed(x + 1.74, z - 2.51, 2.49, 1.74, rust);
    for (let i = 0; i < 2; i++) {
      add(
        "round",
        x - 2.5 + i * 1.17,
        1.31,
        z - 2.68,
        1.17,
        2.52,
        1.17,
        modern ? 0xc2c9c6 : pale,
      );
      add("thatch", x - 2.5 + i * 1.17, 2.89, z - 2.68, 1.17, 0.66, 1.17, iron);
    }
  }
  if (sites.fish) {
    const { z } = sites.fish;
    const piers = early || d.port === false ? [0] : [-4, 0, 4];
    if (!early) {
      box(0, 0.22, z - 2.8, 11, 0.4, 4.7, 0x9f9478);
      shed(-3.45, z - 3.14, 2.71, 2.44, 0x296578);
      shed(3.44, z - 3.14, 2.71, 2.44, rust);
    }
    for (const u of piers) {
      const length = early ? 6 : 8;
      for (let i = 0; i < length * 4; i++)
        box(
          u,
          0.39,
          z - 2 + i * 0.25,
          1.32,
          0.18,
          0.23,
          i % 3 ? wood : 0x9c714a,
        );
      for (const sign of [-1, 1])
        for (let i = 0; i < length; i += 2)
          add(
            "round",
            u + sign * 0.59,
            0.31,
            z - 2 + i,
            0.135,
            0.98,
            0.135,
            wood,
          );
      for (let i = 0; i < 4; i++)
        box(
          u + 0.31,
          0.65,
          z - 1 + i * 0.45,
          0.42,
          0.39,
          0.39,
          i % 2 ? gold : 0x416e76,
        );
      box(u - 0.47, 1.34, z - 1, 0.08, 1.88, 0.08, wood);
      box(u - 0.25, 2.08, z - 1, 0.46, 0.29, 0.038, rust);
      if (!early && modern && d.port !== false) {
        box(u - 0.23, 1.6, z + 1, 0.17, 2.6, 0.17, gold);
        box(u + 0.47, 2.87, z + 1, 1.65, 0.14, 0.16, gold);
        box(u + 1.17, 2.38, z + 1, 0.038, 1.01, 0.038, iron);
      }
    }
  }
  if (sites.salt) {
    const { x, z } = sites.salt;
    box(x, 0.13, z, 7, 0.25, 5, 0xdcd3af);
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        box(
          x + a * 1.66,
          0.26,
          z + b * 1.17,
          3.02,
          0.13,
          2.13,
          a === b ? 0x89b6b0 : 0xe3b5a2,
        );
    for (let i = -2; i < 3; i++)
      add("thatch", x + i * 1.23, 0.51, z + 2.36, 1.14, 0.85, 1.37, 0xfff8e6);
  }
  if (sites.shipyard) {
    const { x, z } = sites.shipyard;
    for (const s of [-1, 1]) box(x + s * 2, 0.28, z, 1.16, 0.57, 7.52, iron);
    box(x, 1, z, 2.4, 1.13, 6.44, rust);
    box(x, 1.66, z - 1.62, 1.82, 1.11, 1.91, 0xe7ded0);
    for (const s of [-1, 1]) box(x + s * 2, 2.44, z, 0.29, 4.88, 0.31, gold);
    box(x, 4.99, z, 5.51, 0.41, 0.55, gold);
  }
}
function hull() {
  const outline = new T.Shape();
  outline.moveTo(-0.42, -1.17);
  outline.lineTo(0.42, -1.17);
  outline.lineTo(0.47, 0.42);
  outline.quadraticCurveTo(0.45, 1.01, 0, 1.4);
  outline.quadraticCurveTo(-0.45, 1.01, -0.47, 0.42);
  outline.closePath();
  return new T.ExtrudeGeometry(outline, {
    depth: 0.34,
    bevelThickness: 0.08,
    bevelSize: 0.05,
    bevelSegments: 1,
  }).rotateX(Math.PI / 2);
}
export function portTraffic(root, c, d, scene, motion) {
  const port = root.userData.sites?.fish;
  if (!port) return;
  const early = d.city.district.level === 0;
  const count = Math.min(early ? 2 : 9, d.life.town.boats);
  const shared = hull(),
    cube = new T.BoxGeometry();
  for (let i = 0; i < count; i++) {
    const boat = new T.Group();
    function piece(g, y, z, w, h, len, color, x = 0) {
      const m = new T.Mesh(g, new T.MeshStandardMaterial({ color }));
      m.scale.set(w, h, len);
      m.position.set(x, y, z);
      m.castShadow = true;
      boat.add(m);
      return m;
    }
    piece(shared, 0.39, 0, 1, 1, 1, [0x973c2b, 0x2a6677, 0x5b3929][i % 3]);
    piece(shared, 0.425, 0, 0.88, 0.4, 0.92, 0xb98d60);
    piece(cube, 1.08, -0.38, 0.051, 1.38, 0.065, 0x65422c);
    if (!early) {
      piece(cube, 0.76, -0.49, 0.67, 0.61, 0.69, 0xffedc3);
      piece(cube, 0.89, -0.49, 0.693, 0.17, 0.71, 0x294957);
      piece(cube, 1.12, -0.49, 0.82, 0.09, 0.84, 0x2e586b);
      piece(cube, 0.63, 0.55, 0.69, 0.27, 0.5, 0x84603c);
      piece(cube, 1.71, -0.38, 0.72, 0.043, 0.063, 0xf3d182);
    } else {
      piece(cube, 0.51, 0.24, 0.96, 0.074, 0.31, 0x633d24);
      piece(cube, 0.5, -0.76, 0.96, 0.074, 0.31, 0x633d24);
    }
    piece(cube, 1.55, -0.38, 0.39, 0.22, 0.038, 0xd4442c, 0.19);
    boat.scale.setScalar(early ? 0.76 : 1);
    scene.add(boat);
    motion.push((time) => {
      const dock = i === 0 || !d.life.town.catch;
      const phase = time * 0.17 + i * Math.PI * 0.77;
      const travel = dock ? 0 : 0.5 - 0.5 * Math.cos(phase);
      const lane = early
        ? i
          ? -1.35
          : 1.35
        : [-5.36, -2.64, -1.36, 1.36, 2.64, 5.36, -5.36, 1.36, 5.36][i];
      const clearance = Math.max(0, travel - 0.72);
      const x = lane + Math.sin(phase) * clearance * 1.8;
      boat.position.set(
        x,
        0.1 + 0.044 * Math.sin(2 * time + i),
        port.z +
          (early ? 3.22 : 2.02) +
          (i >= 6 ? 10.6 : 0) +
          travel * (early ? 4 : 8),
      );
      boat.rotation.set(
        0.045 * Math.sin(1.7 * time + i),
        dock
          ? 0.018
          : Math.atan2(
              clearance * 1.3 * Math.sin(phase * 2),
              Math.sin(phase) || 0.01,
            ),
        0.063 * Math.cos(time + i),
      );
    });
  }
}
