import {
  urbanPlan,
  layoutLot,
  drawParks,
  drawRoads,
  zoneLots,
} from "./urban.js";
import { UNIT, localProfile } from "./region.js";
import { parcels, reserved } from "./industry.js";
import { siteWorks, wardAt } from "./streets.js";
import { foliage, beach, meadows } from "./nature.js";
import { forms, builder, heritage } from "./architecture.js";
import { activity, structures } from "./activity.js";
import { surfaceTexture, seasons } from "./sky.js";
import { countryside, approachMeshes } from "./countryside.js";
import { flag, monument } from "./landmarks.js";
import { works, rubble } from "./recovery.js";
import * as T from "./vendor/three.module.js";
import { landscape } from "./landscape.js";
export function city(detail, c, anchor, q) {
  let seed = (c?.tile ?? detail.ruin?.tile ?? 10) + 421;
  const rand = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const root = new T.Group();
  root.position.copy(anchor);
  root.quaternion.copy(q);
  root.scale.setScalar(UNIT);
  const meshes = new Map();
  const mobile =
    globalThis.matchMedia?.("(pointer: coarse)")?.matches ||
    globalThis.navigator?.maxTouchPoints > 1;
  root.userData.mobile = mobile;
  root.userData.effects = [];
  seasons(root, detail, c);
  const jobs = works(root, detail.life?.town);
  // Share the transform scratch object across all instanced parts.
  const obj = new T.Object3D();
  const shapes = {
    ...forms(mobile),
    broad: foliage(false, mobile),
    pine: foliage(true, mobile),
    box: new T.BoxGeometry(),
    cone: new T.ConeGeometry(0.71, 1, 4).rotateY(Math.PI / 4),
    tree: new T.ConeGeometry(0.55, 1, 7),
    crown: new T.IcosahedronGeometry(0.57, 0),
    rock: new T.DodecahedronGeometry(0.6),
    round: new T.CylinderGeometry(0.46, 0.5, 1, mobile ? 8 : 12),
    thatch: new T.ConeGeometry(0.62, 1, mobile ? 9 : 12),
  };
  function add(type, x, y, z, w, h, d, color, angle = 0, roll = 0) {
    obj.position.set(x, y, z);
    obj.rotation.set(0, angle, roll, "YXZ");
    obj.scale.set(w, h, d);
    obj.updateMatrix();
    if (!meshes.has(type)) meshes.set(type, []);
    meshes.get(type).push([obj.matrix.clone(), color, jobs.current()]);
  }
  const box = (...args) => add("box", ...args);
  const t = detail.tile,
    modern = c?.era >= 9,
    n = c?.n || 0;
  const profile = n ? heritage(c, detail) : null;
  root.userData.profile = profile;
  const build = profile && builder(add, profile);
  // Each lot owns its random stream. A changing forest cannot redraw the skyline.
  function generator(key) {
    let s =
      (Math.imul((c?.tile || 0) + 1, 2654435761) ^
        Math.imul(key + 1, 2246822519)) >>>
      0;
    return () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296;
  }
  // Tall residential buildings house more people per lot. Leave space for
  // growth, but keep roads and industrial yards close to the built district.
  const buildingCount = n
    ? detail.city.district.counts.reduce((a, b) => a + b, 0)
    : 0;
  const blocks = n
    ? Math.min(
        mobile ? 7 : 13,
        Math.ceil(Math.sqrt(n / 240)),
        Math.max(
          detail.isCapital ? 2 : 1,
          Math.ceil(Math.sqrt(buildingCount / 21)),
        ),
      )
    : 0;
  const extent = blocks * 12 + 6,
    coast = detail.zone === "Coast";
  const profileMap = (root.userData.region = localProfile(detail, !!n, extent));
  const { shore } = profileMap;
  const sites = (root.userData.sites = parcels(c, detail, extent));
  if (!n) landscape(root, detail, rand, add);
  else countryside(root, c, detail, extent, add, rand, mobile);
  if (n && detail.city.district.level === 0) {
    const district = detail.city.district;
    root.userData.lots = [];
    const mountain = detail.zone === "Highlands";

    meadows(root, t, coast ? shore : () => 100, mountain, rand, add);
    for (let i = 0; i < (mobile ? 750 : 1700); i++) {
      const x = rand() * 52 - 26,
        z = rand() * 49 - 25,
        r = Math.hypot(x, z);
      if (coast && z > shore(x) - 1) continue;
      if (
        r < 8 ||
        reserved(sites, x, z, 1) ||
        Math.abs(x - root.userData.river(z)) < 2.72
      )
        continue;
      const h = 1.1 + rand() * 2.6;
      if (rand() < t.forest + 0.16) {
        add("round", x, h * 0.24, z, 0.13, h * 0.48, 0.13, 0x4b3524);
        const tone = new T.Color(
          rand() > 0.5 ? 0x254838 : 0x456037,
        ).multiplyScalar(0.8 + rand() * 0.47);
        if (mobile && r > 17)
          add(
            mountain || detail.temp < 10 ? "tree" : "crown",
            x,
            h * 0.72,
            z,
            h * 0.65,
            h,
            h * 0.65,
            tone,
          );
        else if (mountain || detail.temp < 10) {
          for (let l = 0; l < 3; l++)
            add(
              "pine",
              x,
              h * (0.46 + l * 0.18),
              z,
              h * (0.56 - 0.11 * l),
              h * 0.53,
              h * (0.56 - 0.11 * l),
              tone,
            );
        } else add("broad", x, h * 0.62, z, h * 0.69, h * 0.82, h * 0.74, tone);
        add(
          "round",
          x + 0.29,
          0.017,
          z - 0.22,
          h * 0.59,
          0.03,
          h * 0.51,
          0x435232,
        );
      } else add("rock", x, 0.05, z, 0.5, 0.22, 0.37, 0x85836b);
    }
    const lots = [];
    for (const k of [3, 0, 4]) {
      const count = district.counts[k],
        shown = Math.min(count, k === 3 ? 1 : k === 0 ? 17 : 5);
      for (let i = 0; i < shown; i++) {
        const scale = Math.ceil(count / shown);
        const added = detail.life?.town.added?.[k] ?? 0;
        lots.push({
          k,
          unitScale: scale,
          building: shown - i <= Math.ceil(added / scale),
        });
      }
    }
    for (const [k, staff] of (c.work || []).entries())
      if (staff) lots.push({ k: k + 8, unitScale: 1 });
    const ringLots = lots.filter((l) => l.k !== 3);
    lots.forEach((lot, i) => {
      const { k } = lot,
        random = generator(i),
        idx = ringLots.indexOf(lot);
      const inner = idx < 10,
        number = inner ? Math.min(10, ringLots.length) : ringLots.length - 10;
      const angle =
        (idx < 0 ? 0 : ((idx % 10) * Math.PI * 2) / number) +
        (inner ? 0.15 : 0.43);
      const r = k === 3 ? 0 : (inner ? 3.92 : 6.52) + random() * 0.21;
      const x = Math.sin(angle) * r,
        z = Math.cos(angle) * r;
      const size = k === 3 ? 2.25 : 1.54 + random() * 0.25;
      Object.assign(lot, { x, z });
      root.userData.lots.push(lot);
      for (let j = 0; j < r; j += 0.2)
        add(
          "round",
          (x * j) / r,
          0.031,
          (z * j) / r,
          0.5 + rand() * 0.2,
          0.018,
          0.69,
          0xa89265,
        );
      add("round", x, 0.045, z, size * 1.5, 0.035, size * 1.47, 0xad9167);
      add(
        "round",
        x + 0.4,
        0.07,
        z - 0.29,
        size * 1.18,
        0.025,
        size * 1.04,
        0x5f5038,
      );
      if (
        !lot.building &&
        k !== 3 &&
        generator(5000 + i)() < (c.damage || 0) * 0.49
      ) {
        rubble(add, lot, random);
        return;
      }
      jobs.begin(lot);
      build(lot, size, k === 3 ? 0 : angle + Math.PI, random);
      jobs.end();
    });
    if (!detail.life)
      for (let i = 0; i < Math.min(n, 45); i++) {
        const x = rand() * 12 - 6,
          z = rand() * 12 - 6;
        if (root.userData.lots.some((l) => Math.hypot(l.x - x, l.z - z) < 1.3))
          continue;
        add("round", x, 0.22, z, 0.14, 0.34, 0.14, i % 2 ? 0x755241 : 0xd7bd92);
        add("rock", x, 0.44, z, 0.14, 0.15, 0.14, 0x704732);
      }
  } else if (n) {
    const form = urbanPlan(c, detail, blocks);
    const { map, lots } = form;
    // Trade and other towns in the realm bring their own pigments and
    // gables. Builders adapt them to the host's site, materials and era.
    const influences = (detail.influences ?? []).slice(0, 3).map((neighbor) => {
      const donor = neighbor.district;
      const local = detail.city.district;
      const district = {
        ...local,
        roof: donor?.roof ?? neighbor.roof ?? local.roof,
        tint:
          donor?.tint ?? Math.abs(Math.floor((neighbor.culture ?? 0) * 7) % 6),
      };
      const mixed = heritage(
        { ...neighbor, era: c.era },
        { ...detail, city: { ...detail.city, district } },
      );
      return { build: builder(add, mixed), origin: neighbor.name };
    });
    root.userData.streetMap = map;
    drawRoads(
      form,
      modern && detail.road !== false,
      box,
      root.userData.approaches,
    );
    approachMeshes(root.userData.approaches, modern, box);
    const plaza =
      detail.isCapital && detail.realm?.colors?.length === 3
        ? (x, z) => monument(root, x, z, add, profile, detail.realm)
        : null;
    drawParks(form, add, detail, plaza);
    const historic = modern
      ? builder(add, {
          ...profile,
          era: 4,
          level: 2,
          wall: form.alpine ? 0xb5ada1 : 0xd1ae85,
        })
      : null;
    // Crosswalks and lamps follow intersections. Utilities, gatehouses
    // and the north-south railway retain their fixed approach geometry.
    function furniture(x, y, z, w, h, d, col) {
      if (
        Math.abs(x) < form.edge + 2 &&
        Math.abs(z) < form.edge + 2 &&
        w < 1 &&
        d < 1 &&
        Math.abs(x) !== 1.25
      ) {
        const [u, v] = map(x, z);
        box(u, y, v, w, h, d, col);
      } else box(x, y, z, w, h, d, col);
    }
    const district = detail.city.district,
      types = [];
    const raw = buildingCount;
    const count = Math.min(raw, lots.length);
    root.userData.lots = [];
    // Spread working facilities through the city without inventing extra instances.
    const remaining = district.counts.slice();
    const pick = generator(-1);
    let total = raw;
    for (let k = 0; k < remaining.length; k++)
      if (remaining[k]) {
        types.push(k);
        remaining[k]--;
        total--;
      }
    while (types.length < count) {
      let roll = pick() * total;
      const k = remaining.findIndex((v) => (roll -= v) < 0);
      types.push(k);
      remaining[k]--;
      total--;
    }
    structures({
      district,
      types,
      lots,
      root,
      urban: form.urban,
      box: furniture,
      add,
      extent,
      t,
      modern,
      detail,
      c,
      rand,
    });
    zoneLots(lots, types, sites);
    const shown = Array.from(
      { length: 8 },
      (_, k) => types.filter((v) => v === k).length,
    );
    // Allocate visible construction from the newest lots inward. Protect
    // long-established public buildings when only a few are being added.
    const remainingVisible = shown.slice();
    let restored = detail.life?.town.restored || 0;
    for (const [i, address] of lots.entries()) {
      const { x, z, street, yaw } = layoutLot(form, address);
      const k = types[i],
        random = generator(i);
      const lot = {
        x,
        z,
        k,
        street,
        unitScale: k < 8 ? Math.ceil(district.counts[k] / shown[k]) : 1,
      };
      const m = detail.life?.town;
      const ward = wardAt(x, z);
      lot.ward = ward;
      if (m && k < 8) {
        lot.building =
          --remainingVisible[k] < Math.ceil(m.added[k] / lot.unitScale);
        if (lot.building && restored > 0) {
          lot.rebuilding = true;
          restored -= lot.unitScale;
        }
      }
      root.userData.lots.push(lot);
      box(
        x,
        0.035,
        z,
        3.27,
        0.07,
        3.27,
        k === 4
          ? 0x7d8b45
          : modern
            ? [0x969889, 0x86796c, 0x91a682, 0x988e77][ward]
            : [0xa58e69, 0x987b5f, 0x928573, 0x9d825e][ward],
        yaw - street[2],
      );
      if (random() < (c.damage || 0) * 0.49 && !lot.building) {
        rubble(add, lot, random);
        continue;
      }
      const income = m?.incomes[ward] ?? 1;
      lot.historic =
        !!historic &&
        Math.hypot(x, z) < 13 &&
        [0, 3, 6, 9].includes(k) &&
        !lot.building;
      let construct = lot.historic ? historic : build;
      if (!lot.historic && k === 0 && influences.length) {
        const block =
          Math.floor(address.gx / 12) + Math.floor(address.gz / 12) * 128;
        const patch = generator(block + 10000);
        if (generator(i + 50000)() < (patch() < 0.31 ? 0.57 : 0.14)) {
          const guest = influences[Math.floor(patch() * influences.length)];
          construct = guest.build;
          lot.influence = guest.origin;
        }
      }
      jobs.begin(lot);
      construct(
        lot,
        k === 0
          ? (1.72 + random() * 0.39) * Math.min(1.11, 0.8 + income * 0.23)
          : 2.41,
        yaw,
        random,
      );
      jobs.end();
      if (k === 0 && m && income > m.incomes.reduce((a, b) => a + b) / 4) {
        box(x + 1.25, 0.32, z, 0.18, 0.61, 1.96, 0x466c3d);
        box(x, 0.15, z + 1.3, 1.25, 0.14, 0.17, 0xe4dab9);
      }
      if (k === 0 && (profile.greenery || random() < 0.48)) {
        box(x - 1.21, 0.24, z - 1.16, 0.08, 0.48, 0.08, 0x513c23);
        add("rock", x - 1.21, 0.6, z - 1.16, 0.59, 0.68, 0.61, 0x315332);
      }
    }
    if (n > 3000 && !modern)
      for (const sign of [-1, 1]) {
        box(sign * extent, 1, 0, 0.8, 2, 2 * extent, 0x948b7e);
        box(0, 1, sign * extent, extent * 2, 2, 0.8, 0x948b7e);
      }
  }
  if (n && coast) beach(root, (x) => shore(x) - 1.35);
  if (n) {
    const intact = root.userData.lots.filter((l) => !l.ruin);
    const seat =
      intact.find((l) => l.k === 11) ??
      intact.find((l) => l.k === 3) ??
      intact.find((l) => l.k === 0);
    flag(root, detail.realm, seat, detail.isCapital, add);
    siteWorks(root, c, detail, extent, box, add, jobs);
  }
  if (root.userData.streetMap) {
    for (const site of Object.values(sites))
      if (site.inside)
        site.street = root.userData.lots.find(
          (l) => l.x === site.x && l.z === site.z,
        )?.street;
  }
  for (const [name, rows] of meshes) {
    const inst = new T.InstancedMesh(
      shapes[name],
      new T.MeshStandardMaterial({ roughness: 0.86 }),
      rows.length,
    );
    rows.forEach(([mat, col], i) => {
      inst.setMatrixAt(i, mat);
      inst.setColorAt(i, new T.Color(col));
    });
    if (name === "broad" || name === "pine") inst.material.vertexColors = true;
    jobs.attach(inst, rows);
    const foliage =
      name === "broad" || name === "crown"
        ? 1
        : name === "pine" || name === "tree"
          ? 0.12
          : 0;
    surfaceTexture(inst.material, root.userData.season, foliage);
    inst.castShadow = true;
    inst.receiveShadow = true;
    root.add(inst);
  }
  activity(root, c, detail, extent, rand);
  return root;
}
