import * as T from "./vendor/three.module.js";

// A roof section runs from eave to eave, extruded along the ridge.
// The y range is centered to match the other instanced primitives.
function section(profile) {
  const shape = new T.Shape(profile.map(([x, y]) => new T.Vector2(x, y - 0.5)));
  return new T.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
  }).translate(0, 0, -0.5);
}
export function forms(mobile = false) {
  return {
    gable: section([
      [-0.5, 0],
      [0, 1],
      [0.5, 0],
    ]),
    sweep: section([
      [-0.5, 0.18],
      [-0.36, 0.22],
      [-0.18, 0.48],
      [0, 1],
      [0.18, 0.48],
      [0.36, 0.22],
      [0.5, 0.18],
      [0.5, 0],
      [-0.5, 0],
    ]),
    vault: section(
      Array.from({ length: 13 }, (_, i) => [
        -0.5 * Math.cos((i * Math.PI) / 12),
        Math.sin((i * Math.PI) / 12),
      ]),
    ),
    dome: new T.SphereGeometry(
      0.5,
      mobile ? 11 : 18,
      mobile ? 5 : 8,
      0,
      2 * Math.PI,
      0,
      Math.PI / 2,
    )
      .scale(1, 2, 1)
      .translate(0, -0.5, 0),
    octagon: new T.CylinderGeometry(0.5, 0.5, 1, 8).rotateY(Math.PI / 8),
  };
}

const traditions = {
  keel: [
    "Keel houses",
    "Deep overhangs shelter timber decks. A raised spine echoes the hulls of fishing boats.",
  ],
  sail: [
    "Wind pavilions",
    "Swept roofs and forked finials rise above open decks.",
  ],
  shell: [
    "Shell lodges",
    "Round rooms beneath bell-shaped roofs share a raised platform with the landing.",
  ],
  ridge: [
    "Ridge halls",
    "Deep triangular roofs shed snow above heavy stone footings.",
  ],
  crag: [
    "Crag towers",
    "Narrow upper rooms and tiered slate caps shelter a compact mountain footprint.",
  ],
  lodge: [
    "Forest chalets",
    "Wide gables shelter a carved timber gallery and stacked log ends.",
  ],
  court: [
    "Sun courts",
    "Shaded entrances, open roof terraces and wind towers keep the hottest rooms cool.",
  ],
  garden: [
    "Garden pavilions",
    "Overlapping eaves and garden porches frame a sheltered entrance.",
  ],
  reed: [
    "Reed vaults",
    "Arched roof ribs span long rooms built alongside the fields.",
  ],
  hearth: [
    "Hearth circles",
    "Concentric thatch and a roof vent surround the common hearth.",
  ],
};
const dyes = [0xa73f2e, 0x28658a, 0xc17725, 0x247765, 0x704269, 0x37586c];
const roofs = [0xa44d32, 0x395675, 0xb66734, 0x35675d, 0x735264, 0x545466];
const wood = 0x563622,
  ivory = 0xffdf9b,
  dark = 0x30272b,
  gold = 0xe2ae50;
const sides = [-1, 1];
export function heritage(c, d) {
  const b = d.city.district;
  const branch = Math.floor((Math.max(c.lineage || 1, 1) - 1) / 64);
  const dialect = c.dialect || 0;
  const motif = (branch + dialect) % 3;
  const creed = d.society?.creed || c.creed || "";
  let faith = 0;
  for (const letter of creed)
    faith = (Math.imul(faith, 31) + letter.charCodeAt(0)) >>> 0;
  const family = (branch + Math.floor(branch / 3)) % 3;
  const coast = d.zone === "Coast",
    mountain = d.zone === "Highlands";
  const style = coast
    ? ["sail", "keel", "shell"][family]
    : mountain
      ? ["ridge", "crag", "lodge"][family]
      : b.roof === "Flat"
        ? "court"
        : ["hearth", "garden", "reed"][family];
  const [name, note] = traditions[style];
  const pigment = dyes[b.tint] ?? dyes[0],
    accent = dyes[(dialect + branch + 2) % 6];
  const wall =
    {
      Timber: 0xc4905d,
      Stone: 0xb5ada1,
      "Earth brick": 0xe5bb85,
      Concrete: 0xd7d7c9,
    }[b.material] ?? 0xc4905d;
  const roof =
    b.level === 0
      ? mountain
        ? 0x67594b
        : 0xb58245
      : (roofs[b.tint] ?? roofs[0]);
  const genes = c.traits || d.city.units?.[0]?.genes || [];
  return {
    style,
    name,
    note,
    coast,
    mountain,
    motif,
    faith: faith % 4,
    sacred: !!d.society?.sacred,
    livery: d.realm?.colors,
    pigment,
    accent,
    wall,
    roof,
    level: b.level,
    era: c.era,
    automation: c.automation || 0,
    tint: b.tint,
    steep: b.roof === "Steep",
    motifName: ["twin stripes", "chevrons", "inlaid diamonds"][motif],
    stage: [
      "Founding craft",
      "Village workshops",
      "Guild construction",
      "Industrial construction",
      "Metropolitan design",
    ][b.level],
    base: coast
      ? 0.4 + (genes[1] || 0) * 0.31
      : mountain
        ? 0.2 + (genes[6] || 0) * 0.13
        : 0.09,
    slope: mountain ? 1 + (genes[7] || 0) * 0.24 : 1,
    greenery: (genes[4] || 0) > 0.35 || b.style === "Garden district",
  };
}

// Build in local coordinates so windows, balconies and doors face the same road.
export function builder(add, p) {
  const { style, level, era, pigment, accent, coast, mountain, base } = p;
  const camp = level === 0,
    industrial = era >= 7,
    modern = era >= 9;
  const circular = style === "shell" || style === "hearth";
  return function build(lot, size, angle, rand) {
    const { x, z, k } = lot,
      near = camp || Math.hypot(x, z) < 42;
    const cos = Math.cos(angle),
      sin = Math.sin(angle);
    let top = 0;
    function part(type, u, y, v, w, h, d, col, yaw = 0, roll = 0) {
      add(
        type,
        x + u * cos + v * sin,
        y,
        z + v * cos - u * sin,
        w,
        h,
        d,
        col,
        angle + yaw,
        roll,
      );
      top = Math.max(top, y + h / 2);
    }
    const box = (...args) => part("box", ...args);
    const tone = new T.Color(p.wall).multiplyScalar(0.82 + rand() * 0.26);
    const cover = new T.Color(p.roof)
      .lerp(
        new T.Color(accent),
        camp ? 0.12 : 0.06 + 0.37 * Math.sin(x * 1.18 - z * 0.79) ** 2,
      )
      .multiplyScalar(0.85 + rand() * 0.27);
    const trim =
      (k === 11 || k === 3) && p.livery
        ? p.livery[0]
        : rand() < 0.26
          ? accent
          : pigment;
    const glass = modern ? 0x406377 : 0x35282a;
    const beam = modern ? 0x637078 : wood;
    const fancy = k === 3 || k === 8 || k === 9 || k === 11;
    const variant =
      k === 0 && !camp ? (Math.floor(rand() * 5) + p.motif) % 5 : 0;
    const w =
        size *
        (fancy ? 1.04 : variant === 1 ? 0.78 : variant === 2 ? 1.04 : 0.91),
      d = size * (fancy ? 0.82 : variant === 2 ? 0.69 : 0.81);
    const height = camp
      ? fancy
        ? 1.08
        : 0.74
      : fancy
        ? 1.95
        : modern
          ? 1.3 + rand() * 1.7
          : 0.94 + rand() * 0.4;
    function crest(y, v) {
      if (!near) return;
      box(0, y, v, 0.55, 0.17, 0.044, trim);
      if (p.motif === 0)
        for (const s of sides)
          box(s * 0.09, y, v + 0.03, 0.047, 0.15, 0.022, ivory);
      if (p.motif === 1)
        for (const s of sides)
          box(s * 0.068, y, v + 0.03, 0.18, 0.035, 0.022, ivory, 0, s * 0.62);
      if (p.motif === 2)
        box(0, y, v + 0.03, 0.115, 0.115, 0.022, gold, 0, Math.PI / 4);
    }
    function cap(u, y, v, width, depth, rise, c = cover, decor = false) {
      const rw = width * 1.16,
        rd = depth * 1.17;
      if (style === "court") {
        box(u, y + 0.05, v, rw, 0.12, rd, trim);
        for (const s of sides) {
          box(u, y + 0.18, v + s * depth * 0.47, width, 0.24, 0.09, tone);
          box(u + s * width * 0.47, y + 0.18, v, 0.09, 0.24, depth, tone);
        }
        box(u - width * 0.28, y + 0.36, v - depth * 0.24, 0.37, 0.7, 0.4, tone);
        box(
          u - width * 0.28,
          y + 0.63,
          v - depth * 0.24,
          0.39,
          0.13,
          0.42,
          dark,
        );
        box(
          u - width * 0.28,
          y + 0.74,
          v - depth * 0.24,
          0.48,
          0.08,
          0.52,
          trim,
        );
        if (decor)
          part("dome", u, y + 0.3, v, width * 0.55, 0.6, depth * 0.62, c);
        return;
      }
      if (circular) {
        part("round", u, y, v, rw, 0.13, rd, trim);
        part(
          style === "shell" ? "dome" : "thatch",
          u,
          y + rise * 0.5,
          v,
          rw,
          rise,
          rd,
          c,
        );
        part("round", u, y + rise, v, 0.28, 0.18, 0.28, wood);
        part("thatch", u, y + rise + 0.16, v, 0.42, 0.22, 0.42, trim);
        return;
      }
      if (style === "crag" || style === "garden") {
        const tiers = decor ? 3 : 2;
        for (let j = 0; j < tiers; j++) {
          const scale = 1 - j * 0.19,
            bottom = y + j * rise * 0.48;
          box(
            u,
            bottom,
            v,
            rw * scale,
            0.095,
            rd * scale,
            j === 0 ? beam : trim,
          );
          part(
            "cone",
            u,
            bottom + rise * 0.39,
            v,
            rw * scale,
            rise * 0.8,
            rd * scale,
            c,
          );
          if (j + 1 < tiers)
            box(
              u,
              bottom + rise * 0.36,
              v,
              rw * scale * 0.57,
              rise * 0.58,
              rd * scale * 0.57,
              tone,
            );
        }
        part(
          "thatch",
          u,
          y + rise * (tiers * 0.48 + 0.34),
          v,
          0.23,
          0.44,
          0.23,
          gold,
        );
        return;
      }
      const curve = style === "sail" || style === "keel";
      const shape = style === "reed" ? "vault" : curve ? "sweep" : "gable";
      box(u, y, v, rw, 0.08, rd, beam);
      part(shape, u, y + rise * 0.5, v, rw, rise, rd, c);
      if (near || decor) {
        box(u, y + rise, v, 0.094, 0.09, rd + 0.18, trim);
        for (const s of sides) {
          box(u + s * rw * 0.48, y + 0.055, v, 0.087, 0.12, rd + 0.07, trim);
          if (curve)
            box(u, y + rise + 0.11, v + s * rd * 0.5, 0.1, 0.28, 0.12, ivory);
          if (shape === "gable")
            box(
              u + s * rw * 0.25,
              y + rise * 0.5,
              v + rd * 0.5,
              Math.hypot(rw * 0.5, rise),
              0.065,
              0.065,
              ivory,
              0,
              -s * Math.atan2(rise, rw * 0.5),
            );
        }
        if (shape === "vault")
          for (const s of [-1, 0, 1])
            part(
              "vault",
              u,
              y + rise * 0.51,
              v + s * rd * 0.38,
              rw + 0.03,
              rise * 1.03,
              0.062,
              trim,
            );
      }
    }
    function platform() {
      if (coast) {
        for (const s of sides)
          for (const a of sides)
            box(s * w * 0.38, base / 2, a * d * 0.39, 0.117, base, 0.117, wood);
        box(0, base, 0, w * 1.14, 0.13, d * 1.27, wood);
        if (near)
          for (let j = 1; j <= 3; j++)
            box(
              0,
              base * (1 - j / 4),
              d * 0.57 + j * 0.107,
              0.54,
              0.12,
              0.22,
              tone,
            );
      } else if (mountain)
        box(0, base * 0.5, 0, w * 1.1, base, d * 1.13, 0x79746e);
    }
    function hall() {
      platform();
      const y = height + base,
        front = d * 0.5;
      const kind = circular ? "round" : style === "crag" ? "octagon" : "box";
      part(kind, 0, base + height / 2, 0, w, height, d, tone);
      part(kind, 0, y - 0.08, 0, w + 0.055, 0.117, d + 0.055, trim);
      const rise =
        w *
        (style === "ridge"
          ? 0.73
          : p.steep
            ? 0.57
            : style === "reed"
              ? 0.38
              : 0.43) *
        p.slope;
      if (variant === 1) {
        // Two parallel ridges share a lower side wing. A projecting chimney
        // anchors the gable, or the roof gains a sheltered wind scoop.
        const shape = coast ? "sweep" : style === "reed" ? "vault" : "gable";
        part(
          shape,
          -w * 0.16,
          y + rise * 0.47,
          0,
          w * 0.92,
          rise * 0.97,
          d * 1.12,
          cover,
        );
        part(
          shape,
          w * 0.35,
          y + rise * 0.34,
          0,
          w * 0.58,
          rise * 0.69,
          d * 1.15,
          trim,
        );
        box(
          -w * 0.35,
          y + rise * 0.57,
          -d * 0.22,
          0.2,
          rise * 1.16,
          0.26,
          tone,
        );
        box(-w * 0.35, y + rise * 1.17, -d * 0.22, 0.27, 0.11, 0.34, beam);
      } else if (variant === 2) {
        // Recessed top floor with an open terrace and a shaded loggia.
        box(0, y + 0.039, 0, w * 1.12, 0.13, d * 1.17, trim);
        box(-w * 0.16, y + 0.33, -d * 0.08, w * 0.66, 0.59, d * 0.76, tone);
        box(-w * 0.16, y + 0.37, d * 0.303, w * 0.49, 0.19, 0.031, glass);
        cap(
          -w * 0.16,
          y + 0.63,
          -d * 0.08,
          w * 0.67,
          d * 0.76,
          rise * 0.47,
          cover,
        );
        box(w * 0.38, y + 0.18, d * 0.37, w * 0.26, 0.19, d * 0.17, 0x59783c);
      } else if (variant === 3 && modern && !mountain) {
        // Flat solar canopy, water tank and planted roof edge.
        box(0, y + 0.05, 0, w * 1.08, 0.14, d * 1.09, tone);
        for (let j = 0; j < 3; j++)
          box(
            -w * 0.12,
            y + 0.24,
            d * (j - 1) * 0.246,
            w * 0.66,
            0.055,
            d * 0.215,
            0x254862,
            0,
            0.17,
          );
        part("round", w * 0.33, y + 0.33, -d * 0.25, 0.4, 0.51, 0.4, trim);
        box(0, y + 0.174, d * 0.45, w * 0.99, 0.185, 0.13, 0x5d7c40);
      } else
        cap(0, y, 0, w, d, rise * (variant === 4 ? 1.29 : 1), cover, fancy);
      if (!circular) {
        if (near)
          for (let j = 0.38; j < height - 0.2; j += 0.65) {
            box(0, base + j, 0, w + 0.025, 0.2, d * 0.41, glass);
            box(0, base + j, -front, w * 0.5, 0.21, 0.048, glass);
            box(0, base + j - 0.12, -front, w * 0.6, 0.05, 0.12, trim);
          }
        if (modern && height > 1.7)
          box(0, base + height * 0.64, 0, w + 0.05, 0.09, d + 0.05, trim);
      } else if (!camp && near) {
        // Recessed windows and a projecting belt follow the round facade.
        const floors = modern && height > 1.84 ? 2 : 1;
        for (let i = 1; i <= floors; i++) {
          const sill = base + (height * (i - 0.24)) / floors;
          part("round", 0, sill, 0, w * 1.032, 0.24, d * 1.032, glass);
          part("round", 0, sill - 0.14, 0, w * 1.09, 0.08, d * 1.09, trim);
        }
        for (let j = 0; j < 6; j++) {
          const a = (j * Math.PI) / 3 + 0.53;
          box(
            w * 0.483 * Math.sin(a),
            base + height * 0.55,
            d * 0.483 * Math.cos(a),
            0.107,
            height * 0.87,
            0.11,
            beam,
            a,
          );
        }
      }
      if (!near && !fancy) return;
      const door = Math.min(height * 0.77, 0.88);
      box(0, base + door / 2, front, 0.42, door, 0.094, dark);
      crest(base + door + 0.045, front + 0.04);
      // Keep small fittings in the pedestrian district. The entrance, shutters
      // and porch are built in lot space, including on curved streets.
      if (near && (camp || Math.hypot(x, z) < 23)) {
        box(
          0,
          base + door * 0.48,
          front + 0.053,
          0.32,
          door * 0.92,
          0.024,
          modern ? glass : beam,
        );
        box(
          0.108,
          base + door * 0.48,
          front + 0.074,
          0.036,
          0.038,
          0.034,
          gold,
        );
        for (const s of sides) {
          const u = s * w * 0.29,
            v = front * (circular ? 0.73 : 1);
          box(
            u,
            base + height * 0.54,
            v + 0.042,
            0.024,
            0.24,
            0.025,
            modern ? ivory : beam,
          );
          if (!circular && !modern)
            box(
              u - s * w * 0.118,
              base + height * 0.54,
              v + 0.043,
              0.06 * w,
              0.254,
              0.037,
              trim,
            );
        }
        if (mountain && !modern && style !== "crag") {
          const chimney = y + rise * 0.78;
          box(
            -w * 0.29,
            (chimney + y) * 0.5,
            -d * 0.28,
            0.17,
            rise * 0.78,
            0.18,
            0x847973,
          );
          box(-w * 0.29, chimney, -d * 0.28, 0.22, 0.085, 0.235, 0x514443);
        } else if (coast) {
          for (const s of sides) {
            box(s * w * 0.44, base + 0.19, -d * 0.59, 0.063, 0.36, 0.065, beam);
            box(s * w * 0.44, base + 0.19, -d * 0.31, 0.063, 0.36, 0.065, beam);
          }
          box(0, base + 0.36, -d * 0.59, w * 0.94, 0.055, 0.067, trim);
        } else if (style === "court" || style === "garden") {
          for (let j = -2; j <= 2; j++)
            box(
              j * w * 0.176,
              base + height * 0.82,
              front + 0.2,
              w * 0.172,
              0.062,
              0.39,
              j % 2 ? trim : ivory,
            );
        }
      }
      for (const s of sides) {
        if (!circular) {
          box(
            s * w * 0.425,
            base + height * 0.5,
            front,
            0.084,
            height,
            0.085,
            beam,
          );
          if (style === "lodge")
            for (let j = 0; j < 4; j++)
              box(
                s * w * 0.485,
                base + 0.1 + j * 0.18,
                0,
                0.105,
                0.098,
                d + 0.18,
                wood,
              );
        }
        box(
          s * w * 0.29,
          base + height * 0.54,
          front * (circular ? 0.73 : 1),
          w * 0.17,
          0.23,
          0.076,
          glass,
        );
        box(
          s * w * 0.29,
          base + height * 0.54 - 0.123,
          front * (circular ? 0.73 : 1),
          w * 0.21,
          0.042,
          0.124,
          trim,
        );
        if (fancy || style === "lodge" || style === "keel") {
          box(
            s * w * 0.37,
            base + height * 0.38,
            front + 0.245,
            0.077,
            height * 0.8,
            0.077,
            beam,
          );
        }
      }
      if (fancy || style === "lodge" || style === "keel") {
        box(0, base + height * 0.79, front + 0.16, w * 0.96, 0.07, 0.44, trim);
        box(0, base + 0.014, front + 0.14, w * 0.98, 0.079, 0.4, beam);
      }
      if (fancy) {
        const pole = w * 0.54;
        box(pole, 1, front, 0.049, 2, 0.049, beam);
        box(pole + 0.147, 1.77, front, 0.29, 0.38, 0.05, trim);
        box(pole + 0.147, 1.68, front, 0.293, 0.05, 0.06, ivory);
      }
    }
    function tower() {
      const h = 4.7 + rand() * 10.8;
      const facade = [0x3a586c, 0x497674, 0x34455e, 0x64575b, 0x507685][
        variant
      ];
      const shape =
        variant === 1 || variant === 4 || circular ? "octagon" : "box";
      const plants = p.greenery || era >= 17;
      function section(u, y, width, depth, rise, bands) {
        part(shape, u, y + rise * 0.5, 0, width, rise, depth, facade);
        for (let j = 0; j < bands; j++) {
          const level = y + (j * rise) / bands;
          const garden = plants && j % 4 === 3;
          const overhang = garden ? 0.23 : 0.09;
          part(
            shape,
            u,
            level + 0.079,
            0,
            width + overhang,
            garden ? 0.156 : 0.099,
            depth + overhang,
            garden ? 0x608144 : j % 3 === 1 ? trim : tone,
          );
        }
        part(
          shape,
          u,
          y + rise + 0.06,
          0,
          width + 0.12,
          0.13,
          depth + 0.12,
          trim,
        );
      }
      lot.tower = variant;
      if (variant === 1) {
        // Successive setbacks step away from the street to reveal roof gardens.
        for (let j = 0; j < 3; j++)
          section(
            w * (j - 1) * 0.074,
            (h * j) / 3,
            w * (1.21 - 0.275 * j),
            d * (1.21 - 0.24 * j),
            h / 3,
            Math.ceil(h / 2.35),
          );
        part("thatch", w * 0.074, h + 0.41, 0, w * 0.65, 0.63, d * 0.7, cover);
        part("round", w * 0.074, h + 1.08, 0, 0.087, 1.09, 0.087, ivory);
      } else if (variant === 2) {
        // Connected towers of different heights, one shared podium.
        box(0, 0.53, 0, w * 1.15, 1.06, d * 1.16, tone);
        for (const s of sides) {
          const rise = (h - 1) * (s < 0 ? 0.71 : 1);
          section(
            s * w * 0.32,
            1,
            w * 0.45,
            d * 0.83,
            rise,
            Math.ceil(rise / 0.83),
          );
        }
        box(0, h * 0.51, 0, w * 0.68, 0.44, d * 0.51, trim);
        box(0, h * 0.51, 0, w * 0.67, 0.25, d * 0.54, glass);
      } else if (variant === 3) {
        // Tall external fins and a sloping glass crown.
        box(0, h * 0.48, 0, w, h * 0.96, d, facade);
        for (const s of sides) {
          for (const axis of [-0.48, -0.15, 0.15, 0.48]) {
            const rise = h * (0.98 + 0.097 * axis);
            box(
              w * axis,
              rise * 0.5,
              s * d * 0.51,
              0.096,
              rise,
              0.115,
              axis > 0 ? tone : trim,
            );
          }
          for (let j = 1; j < h - 0.41; j += 1.72)
            box(s * w * 0.5, j, 0, 0.075, 0.22, d, accent);
        }
        box(0, h * 0.96, 0, w * 0.95, 0.77, d * 0.91, facade);
        box(0, h * 0.96 + 0.38, 0, w * 1.15, 0.21, d * 1.11, tone, 0, 0.24);
        box(0, h * 0.96 + 0.51, 0, w, 0.11, d * 0.87, 0x244362, 0, 0.24);
      } else {
        const height = variant === 4 ? h * 0.62 : h;
        section(0, 0, w, d, height, Math.ceil(height / 0.72));
        for (const s of sides)
          box(s * w * 0.37, height * 0.5, 0, 0.094, height, d + 0.086, tone);
        if (variant === 4) {
          part("round", 0, height + 0.34, 0, w * 1.28, 0.47, d * 1.26, accent);
          part("dome", 0, height + 1, 0, w * 1.16, 0.94, d * 1.19, cover);
        } else cap(0, h + 0.15, 0, w * 0.79, d * 0.78, 0.83, cover);
      }
    }
    if (k === 0 && level === 4 && near && Math.hypot(x, z) > 9 && rand() < 0.31)
      tower();
    else if (k === 0 || k === 3 || k === 9 || k === 11) {
      hall();
      if (k === 9) {
        const base = top - 0.075;
        const finish = p.sacred ? gold : trim;
        part("octagon", 0, base, 0, 0.87, 0.36, 0.87, ivory);
        if (p.faith === 1) {
          for (const s of sides) {
            part("round", s * 0.25, base + 0.51, 0, 0.18, 0.96, 0.18, finish);
            part("cone", s * 0.25, base + 1.13, 0, 0.28, 0.52, 0.28, gold);
          }
          box(0, base + 0.63, 0, 0.84, 0.11, 0.13, ivory);
        } else if (p.faith === 2) {
          for (let j = 0; j < 3; j++)
            part(
              "cone",
              0,
              base + 0.32 + j * 0.34,
              0,
              1.27 - j * 0.28,
              0.5,
              1.27 - j * 0.28,
              j === 1 ? gold : finish,
            );
        } else if (p.faith === 3) {
          part("octagon", 0, base + 0.62, 0, 0.57, 1.04, 0.57, finish);
          part("thatch", 0, base + 1.42, 0, 0.93, 0.72, 0.93, gold);
        } else {
          part("dome", 0, base + 0.42, 0, 1.09, 0.53, 1.09, gold);
          box(0, base + 0.91, 0, 0.073, 0.67, 0.073, trim);
        }
        if (p.sacred) part("rock", 0, top + 0.11, 0, 0.4, 0.38, 0.4, gold);
      }
      if (k === 11)
        for (let i = -2; i <= 2; i++)
          part(
            "round",
            i * 0.43,
            height * 0.38 + base,
            d * 0.5 + 0.22,
            0.13,
            height * 0.76,
            0.13,
            ivory,
          );
    } else if (k === 1 || k === 8) {
      const h = k === 8 ? 2.35 : 1.36;
      box(0, h * 0.5, -0.61, 2.68, h, 1.19, tone);
      cap(0, h, -0.61, 2.68, 1.19, 0.77, cover, k === 8);
      box(-0.91, 0.52, 0.57, 0.85, 1.04, 1.23, tone);
      cap(-0.91, 1.04, 0.57, 0.85, 1.23, 0.48);
      box(0.45, 0.098, 0.69, 1.54, 0.055, 1.02, 0x528366);
      for (let a = -1; a <= 1; a++)
        box(a * 0.81, h * 0.6, -0.61, 0.55, 0.28, 1.22, glass);
      if (near) {
        box(0.45, 0.13, 0.69, 1.43, 0.022, 0.055, ivory);
        for (const s of sides)
          box(0.45 + s * 0.695, 0.13, 0.69, 0.044, 0.022, 0.91, ivory);
        // Paired doors, a sheltered entrance and the local crest face the schoolyard.
        box(-0.91, 0.41, 1.19, 0.54, 0.73, 0.08, beam);
        for (const s of sides) {
          box(-0.91 + s * 0.122, 0.42, 1.24, 0.21, 0.6, 0.035, glass);
          box(-0.91 + s * 0.31, 0.43, 1.38, 0.054, 0.79, 0.057, trim);
          box(0.45, 0.131, 0.69 + s * 0.46, 1.42, 0.022, 0.04, ivory);
          box(0.45 + s * 0.695, 0.24, 0.69, 0.027, 0.23, 0.027, beam);
        }
        box(0.45, 0.29, 0.69, 1.42, 0.06, 0.021, ivory);
        box(-0.91, 0.83, 1.31, 0.8, 0.063, 0.36, trim);
        box(-0.91, 0.105, 1.34, 0.73, 0.11, 0.31, 0x928577);
        crest(0.925, 1.215);
        box(1.38, 0.86, 1.28, 0.032, 1.72, 0.032, beam);
        box(1.175, 1.55, 1.28, 0.41, 0.24, 0.04, trim);
        box(1.175, 1.49, 1.28, 0.415, 0.04, 0.045, ivory);
        for (let j = -1; j <= 1; j++) {
          box(j * 0.81, h * 0.6, -0.61, 0.038, 0.31, 1.24, ivory);
          box(j * 0.81, h * 0.6 - 0.17, -0.61, 0.6, 0.048, 1.28, trim);
        }
      }
      if (k === 8) part("dome", 0.8, h + 0.48, -0.63, 1.12, 1.23, 1.12, accent);
    } else if (k === 2 && p.automation >= 0.3) {
      box(0, 0.64, 0, 2.72, 1.28, 1.95, 0xc8d2d5);
      box(0, 1.36, 0, 2.85, 0.18, 2.14, 0x48596d);
      box(0, 0.65, 0.99, 2.38, 0.82, 0.08, 0x172b42);
      for (const side of [-1, 1]) {
        for (let n = -2; n <= 2; n++)
          box(n * 0.49, 1.49, side * 0.47, 0.45, 0.07, 0.79, 0x27518a);
        box(side * 0.86, 0.45, 1.22, 0.26, 0.82, 0.28, 0xf79324);
        box(
          side * 0.69,
          0.86,
          1.22,
          0.58,
          0.16,
          0.17,
          0xffb328,
          0,
          -side * 0.32,
        );
        box(side * 0.41, 0.66, 1.22, 0.09, 0.34, 0.14, 0xa1afb3);
        box(side * 0.43, 0.49, 1.21, 0.23, 0.08, 0.17, 0x25c5d5);
      }
      box(0, 0.26, 1.26, 1.5, 0.19, 0.46, 0x4f575c);
      for (let n = -2; n <= 2; n++)
        box(n * 0.31, 0.4, 1.26, 0.22, 0.19, 0.29, 0xa5d6e3);
      box(0, 1.11, 1.045, 2.5, 0.08, 0.08, 0x57efec);
    } else if (k === 2) {
      box(0, 0.57, 0, 2.63, 1.14, 1.97, tone);
      if (industrial)
        for (const a of [-1, 0, 1])
          part("gable", a * 0.9, 1.4, 0, 0.92, 0.56, 2.16, 0x64737a);
      else cap(0, 1.14, 0, 2.63, 1.97, 0.78);
      for (const s of sides) {
        const h = industrial ? 3.35 : 1.57;
        part("round", s * 1.04, h / 2, -0.81, 0.37, h, 0.37, 0x914d39);
        part("round", s * 1.04, h - 0.17, -0.81, 0.39, 0.14, 0.39, ivory);
        box(s * 0.6, 0.46, 1, 0.89, 0.91, 0.085, dark);
        if (near) box(s * 0.6, 0.25, 1.05, 0.65, 0.3, 0.03, 0xed7e38);
      }
    } else if (k === 4) {
      if (camp) {
        for (const s of sides) box(s * 0.61, 0.37, 0, 0.09, 0.74, 1.18, wood);
        for (let i = -2; i <= 2; i++)
          box(0, 0.68, i * 0.26, 1.51, 0.07, 0.09, 0xb4864f);
        for (let j = -1; j <= 1; j++)
          part(
            "round",
            j * 0.35,
            0.86,
            0,
            0.3,
            0.34,
            0.34,
            coast ? 0x759091 : 0xdeb155,
          );
      } else {
        for (let i = -3; i <= 3; i++)
          box(
            i * 0.41,
            0.14,
            0,
            0.31,
            0.2,
            3,
            rand() < 0.5 ? 0x879644 : 0xc2ac55,
          );
        box(-0.63, 0.47, -0.52, 1.18, 0.88, 1.08, tone);
        cap(-0.63, 0.91, -0.52, 1.18, 1.08, 0.55);
        if (near)
          part(
            "round",
            0.55,
            0.68,
            -0.6,
            0.72,
            1.26,
            0.72,
            modern ? 0xa2b1bb : 0xc39355,
          );
      }
    } else if (k === 5) {
      box(0, 1.06, 0, 2.41, 2.11, 2.18, 0xeee8d8);
      for (const y of [0.73, 1.48]) box(0, y, 0, 2.45, 0.24, 2.21, glass);
      box(0, 2.12, 0, 2.62, 0.15, 2.41, trim);
      for (const s of sides)
        box(0, 2.23, 0, s > 0 ? 0.39 : 1.4, 0.09, s > 0 ? 1.4 : 0.39, 0x167f87);
      box(0, 0.89, 1.26, 1.3, 0.11, 0.61, trim);
    } else if (k === 6) {
      for (const s of sides)
        for (const a of sides) {
          box(s * 0.71, 0.32, a * 0.68, 1.08, 0.59, 0.84, tone);
          box(s * 0.71, 0.81, a * 0.68, 0.09, 0.72, 0.09, wood);
          part(
            "gable",
            s * 0.71,
            1.23,
            a * 0.68,
            1.26,
            0.37,
            1.07,
            a === s ? trim : ivory,
          );
        }
    } else if (k === 14) {
      box(0, 0.29, 0, 2.84, 0.57, 2.83, 0x637079);
      part("round", 0, 2.76, 0, 0.86, 4.55, 0.86, 0xeae6dc);
      part("thatch", 0, 5.55, 0, 0.76, 1.19, 0.76, trim);
      box(0.85, 2.48, 0, 0.21, 4.96, 0.25, 0x814737);
      for (let i = 1; i < 5; i++) box(0.52, i, 0, 0.78, 0.08, 0.17, 0x914737);
    } else if (k === 13) {
      for (let i = -2; i <= 2; i++)
        box(i * 0.61, 0.42, 0, 0.49, 0.81, 2.61, 0x3e7683);
      part("round", 0, 0.97, 0, 1.15, 0.63, 2.41, wood);
      box(-1.18, 1.69, 0, 0.15, 3.38, 0.15, gold);
      box(-0.21, 3.28, 0, 2.23, 0.17, 0.2, gold);
      box(0.83, 2.55, 0, 0.04, 1.47, 0.04, beam);
    } else {
      box(0, 0.69, 0, 2.67, 1.38, 2.22, tone);
      cap(0, 1.38, 0, 2.67, 2.22, 0.77);
      for (const i of [-1, 0, 1])
        box(i * 0.79, 0.49, 1.13, 0.6, 0.96, 0.09, glass);
      if (k === 10 || k === 12)
        for (const s of sides) {
          box(s * 1.18, 1.17, -0.95, 0.61, 2.34, 0.61, 0x797469);
          box(s * 1.18, 2.37, -0.95, 0.72, 0.2, 0.72, k === 12 ? trim : beam);
          if (k === 10)
            for (let j = -2; j <= 2; j++)
              box(j * 0.19, 0.8, 1.29, 0.05, 1.61, 0.06, beam);
        }
    }
    lot.height = top;
    lot.angle = angle;
  };
}
