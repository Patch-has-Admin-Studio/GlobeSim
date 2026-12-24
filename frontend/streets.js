import { buildIndustry } from "./industry.js";
import * as T from "./vendor/three.module.js";

export const wards = [
  "North gardens",
  "East yards",
  "West heights",
  "South gate",
];
export const trades = [
  "At home",
  "Teacher",
  "Artisan",
  "Caretaker",
  "Grower",
  "Medic",
  "Merchant",
  "Porter",
  "Scholar",
  "Clergy",
  "Guard",
  "Clerk",
  "Soldier",
  "Shipwright",
  "Engineer",
];
export const goods = ["Food", "Timber", "Ore", "Salt", "Luxuries", "Steel"];
export const wardAt = (x, z) => (x < 0 ? 2 : 0) + (z > 0 ? 1 : 0);
export function siteWorks(root, c, detail, extent, box, add, jobs) {
  const m = detail.life?.town;
  if (!m) return;
  const camp = detail.city.district.level === 0;
  buildIndustry(root, c, detail, extent, box, add);
  const lots = root.userData.lots;
  if (!camp) {
    const abandoned = m.vacated.reduce((a, b) => a + b, 0);
    for (let j = 0; j < Math.min(6, abandoned); j++) {
      const x = extent - 2,
        z = 2.7 + j * 3.4;
      if (z > extent - 3) break;
      box(x, 0.21, z, 2.39, 0.41, 2.17, 0x766554);
      add("rock", x, 0.52, z, 1.29, 0.57, 1.37, 0x696558);
      jobs.begin({ x, z, height: 1.8 }, true);
      for (const s of [-1, 1]) box(x + s, 0.72, z, 0.19, 1.33, 2.12, 0x735e51);
      for (let k = -2; k <= 2; k++)
        box(x, 1.48, z + k * 0.45, 2.17, 0.15, 0.17, 0x534438, 0, k * 0.058);
      jobs.end();
    }
    for (const l of lots.filter((l) => l.building).slice(0, 32)) {
      const ochre = l.rebuilding ? 0x429f97 : 0xdaa348;
      if (l.rebuilding)
        for (let i = 0; i < 5; i++)
          add(
            "rock",
            l.x - 1.32,
            0.19,
            l.z - 1.2 + i * 0.54,
            0.36,
            0.34,
            0.58,
            0x675748,
            i,
          );
      for (const sign of [-1, 1]) {
        box(
          l.x + sign * 1.36,
          l.height * 0.51,
          l.z,
          0.082,
          l.height,
          0.086,
          ochre,
        );
        for (let y = 0.43; y < l.height; y += 0.57)
          box(l.x, y, l.z + sign * 1.36, 2.86, 0.068, 0.1, ochre);
      }
      box(l.x + 1.33, l.height + 0.46, l.z, 0.1, 1.1, 0.12, ochre);
      box(l.x + 0.52, l.height + 1, l.z, 2.1, 0.09, 0.12, ochre);
    }
  }
}
function entrance(l, camp) {
  const [x, z, yaw] = l.street ?? [l.x, l.z, l.angle || 0],
    r = camp ? 1.09 : 1.48;
  return [x + Math.sin(yaw) * r, z + Math.cos(yaw) * r];
}
function route(a, b, camp) {
  const start = entrance(a, camp),
    end = entrance(b, camp);
  if (a === b) return [start, end];
  if (camp) {
    const short = ([x, z]) => {
      const r = Math.max(1, Math.hypot(x, z));
      return [(x * 2) / r, (z * 2) / r];
    };
    return [start, short(start), short(end), end];
  }
  const snap = ([x, z]) => [Math.round(x / 12) * 12, Math.round(z / 12) * 12];
  const [ax, az] = snap(start),
    [bx, bz] = snap(end);
  return [
    start,
    Math.abs(ax - start[0]) < Math.abs(az - start[1])
      ? [ax, start[1]]
      : [start[0], az],
    [ax, az],
    [ax, bz],
    [bx, bz],
    Math.abs(bx - end[0]) < Math.abs(bz - end[1]) ? [bx, end[1]] : [end[0], bz],
    end,
  ];
}
function along(points, t) {
  const key = Math.min(
      points.length - 1.00001,
      Math.max(0, t) * (points.length - 1),
    ),
    j = Math.floor(key),
    f = key - j;
  return points[j].map((v, i) => v + (points[j + 1][i] - v) * f);
}
export function plan(lots, residents, camp, sites = {}, m = {}) {
  const byType = Array.from({ length: 15 }, (_, i) =>
    lots.filter((l) => l.k === i && !l.ruin),
  );
  const fallback = byType[3][0] || lots[0] || { x: 0, z: 0 };
  const homes = Array.from({ length: 4 }, (_, i) =>
    byType[0].filter((l) => wardAt(l.x, l.z) === i),
  );
  const pick = (a, id, other) => a[id % a.length] || other || fallback;
  return residents.map((r, i) => {
    const house =
      r.home === null
        ? fallback
        : pick(homes[r.ward], Math.floor(r.home / 4), pick(byType[0], r.home));
    const profession =
      r.role === 4 && sites.fish && m.boats && i % 3 === 0
        ? ["fish", "Fisher"]
        : r.role === 4 && sites.farm && !sites.farm.inside
          ? ["farm", "Grower"]
          : r.role === 2 && sites.ore && !m.depleted && i % 4 === 1
            ? ["ore", "Miner"]
            : r.role === 2 && sites.timber && i % 4 === 2
              ? ["timber", "Forester"]
              : r.role === 13 && sites.shipyard
                ? ["shipyard", "Shipwright"]
                : null;
    const work = profession
      ? sites[profession[0]]
      : r.role === null
        ? house
        : pick(byType[r.role], r.workplace);
    const market = pick(
        byType[6],
        r.id + r.member,
        pick(byType[4], r.id + r.member),
      ),
      park = pick(byType[3], r.id);
    const angle = i * 2.39996;
    const outing = camp
      ? { ...park, x: Math.sin(angle) * 2.37, z: Math.cos(angle) * 2.37 - 1.09 }
      : park;
    const stops = [house, work, market, outing, house];
    const paths = stops
      .slice(1)
      .map((b, index) => route(stops[index], b, camp));
    const job = r.student
      ? "Student"
      : r.role === null
        ? "Household duties"
        : trades[r.role];
    const name = [
      "Iri",
      "Teo",
      "Lumi",
      "Sora",
      "Nilo",
      "Aven",
      "Vela",
      "Eli",
      "Rin",
      "Caro",
      "Nia",
      "Aru",
    ][(r.id + r.member) % 12];
    return {
      ...r,
      name:
        name +
        " " +
        [
          "Sen",
          "Tor",
          "Ari",
          "Lorne",
          "Kesh",
          "Dai",
          "Venn",
          "Ro",
          "Sola",
          "Pal",
          "Aster",
          "Yan",
          "Luan",
          "Meri",
          "Sael",
          "Ino",
          "Tevi",
        ][(r.id * 7 + r.member * 5) % 17],
      job: profession?.[1] ?? job,
      house,
      work,
      stops,
      paths,
      index: i,
    };
  });
}
export function position(r, hour) {
  const h = (hour + ((r.index % 7) - 3) * 0.13 + 24) % 24;
  const slot =
    h < 6
      ? 0
      : h < 9
        ? 1
        : h < 15
          ? 2
          : h < 16
            ? 3
            : h < 17
              ? 4
              : h < 18
                ? 5
                : h < 20
                  ? 6
                  : h < 21
                    ? 7
                    : 8;
  const leg = Math.min(3, Math.floor(slot / 2)),
    moving = slot % 2 === 1;
  const f =
    slot === 8
      ? 1
      : moving
        ? (h - [6, 15, 17, 20][leg]) / [3, 1, 1, 1][leg]
        : 0;
  const pos = along(r.paths[leg], f);
  const [x, z] = r.map ? r.map(...pos) : pos;
  const activity = moving
    ? r.transit && leg === 0
      ? "Taking transit"
      : "Walking"
    : [
        r.home === null ? "Seeking shelter" : "Home",
        "",
        r.student ? "In class" : r.job,
        "",
        r.stops[2].k === 6 ? "Shopping" : "Collecting food",
        "",
        "Recreation",
        "",
        "Home",
      ][slot];
  return {
    x: x + 0.23 * Math.sin(r.index * 7.31),
    z: z + 0.23 * Math.cos(r.index * 4.17),
    activity,
    moving,
  };
}
export function streets(root, c, d, extent, scene, add, motion, mat, box) {
  const camp = d.city.district.level === 0,
    m = d.life.town;
  const sites = root.userData.sites;
  const list = plan(root.userData.lots, d.life.residents, camp, sites, m);
  const map = root.userData.streetMap || ((x, z) => [x, z]);
  if (!camp) for (const r of list) r.map = map;
  if (!camp) {
    const depot = sites.storage || sites.market || sites.farm;
    const deliveries = [
      [sites.timber, sites.steel || depot, m.logging, 0x935837],
      [sites.ore, sites.steel || depot, m.extracted, 0x505a67],
      [sites.farm, depot, d.society.made[0] - m.catch, 0xe0b14d],
      [sites.fish, depot, m.catch, 0x609fbe],
      [sites.steel, depot, d.society.made[5], 0x768894],
      [sites.salt, depot, d.society.made[3], 0xe4e2c9],
    ].filter(([a, b, n]) => a && b && a !== b && n > 0);
    for (const [a, b, n, col] of deliveries) {
      const path = route(a, b, false);
      const trucks = Math.min(5, Math.ceil(n / 12));
      for (const part of [0, 1, 2])
        add(
          motion,
          box(),
          mat([0x383c40, col, 0xd4b388][part]),
          trucks,
          (o, i, time) => {
            const phase =
              (time * (0.035 - m.congestion * 0.01) + i / trucks) % 1;
            const progress = phase < 0.5 ? phase * 2 : 2 - phase * 2;
            const [x, z] = map(...along(path, progress)),
              [nx, nz] = map(...along(path, Math.min(1, progress + 0.001)));
            const yaw =
              Math.atan2(nx - x, nz - z) + (phase > 0.5 ? Math.PI : 0);
            const shift = part === 2 ? 0.39 : 0;
            o.position.set(
              x + Math.sin(yaw) * shift,
              part === 0 ? 0.31 : 0.55,
              z + Math.cos(yaw) * shift,
            );
            o.rotation.y = yaw;
            o.scale.set(
              0.43,
              part === 0 ? 0.18 : part === 1 && phase > 0.5 ? 0.04 : 0.3,
              part === 0 ? 1.13 : part === 1 ? 0.69 : 0.34,
            );
          },
        );
    }
  }
  const day = (root.userData.day = { list, hour: 8, hold: null, follow: null });
  motion.push((time) => {
    day.hour = day.hold ?? (time * 0.34 + 7) % 24;
    for (const r of list) r.pos = position(r, day.hour);
  });
  // Indoor residents are represented by the occupancy of their buildings.
  const visible = (r) =>
    r.index === day.follow ||
    r.pos.moving ||
    r.pos.activity === "Recreation" ||
    r.index % 5 === 0;
  const people = add(
    motion,
    box(),
    mat(0xffffff),
    list.length,
    (o, i, time) => {
      const r = list[i],
        g = r.genes,
        width = 1 + g[7] * 0.4,
        height = 1 + g[6] * 0.24 + g[4] * 0.15;
      o.position.set(
        r.pos.x,
        0.28 + (r.pos.moving ? Math.sin(time * 11 + i) * 0.024 : 0),
        r.pos.z,
      );
      if (!visible(r)) return o.scale.setScalar(0);
      o.scale.set(0.134 * width, 0.27 * height, 0.102 + g[0] * 0.06);
    },
  );
  list.forEach((r, i) =>
    people.setColorAt(
      i,
      new T.Color([0x447397, 0xb95730, 0xe6c18a, 0x327766][r.ward]),
    ),
  );
  add(
    motion,
    new T.DodecahedronGeometry(0.5),
    mat(0xb97f56),
    list.length,
    (o, i) => {
      const r = list[i];
      o.position.set(r.pos.x, 0.48 + r.genes[6] * 0.05, r.pos.z);
      if (!visible(r)) return o.scale.setScalar(0);
      o.scale.setScalar(0.138 + r.genes[0] * 0.041);
    },
  );
  for (const sign of [-1, 1])
    add(motion, box(), mat(0x45342b), list.length, (o, i, time) => {
      const r = list[i];
      o.position.set(r.pos.x + sign * 0.039, 0.137, r.pos.z);
      if (!visible(r)) return o.scale.setScalar(0);
      o.scale.set(0.05, 0.16, 0.057);
      o.rotation.x = r.pos.moving ? Math.sin(time * 11 + i) * sign * 0.58 : 0;
    });
  const marker = new T.Mesh(
    new T.RingGeometry(0.32, 0.4, 28),
    new T.MeshBasicMaterial({
      color: 0x8affd1,
      depthTest: false,
      transparent: true,
    }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.renderOrder = 8;
  scene.add(marker);
  motion.push(() => {
    const r = list[day.follow];
    marker.visible = !!r;
    if (r) marker.position.set(r.pos.x, 0.17, r.pos.z);
  });
  if (!camp) {
    const buses = m.passengers
      ? Math.min(12, Math.ceil(m.passengers / 1000))
      : 0;
    const trucks = Math.min(
      30,
      d.life.transit.length * 2 +
        (m.extracted > 0 ? 2 : 0) +
        (m.logging > 0 ? 2 : 0),
    );
    const vehicles =
      Math.min(85, Math.ceil(m.congestion * 100)) + buses + trucks;
    const fleet = add(motion, box(), mat(0xffffff), vehicles, (o, i, time) => {
      const speed = (c.era >= 9 ? 3.7 : 1.3) * (1 - 0.6 * m.congestion);
      const a =
        (((time * speed + i * 13.61) % (extent * 2)) - extent) *
        (i % 2 ? 1 : -1);
      const b =
        (i % 2 ? 0.27 : -0.27) +
        12 * Math.round((Math.sin(i * 77) * (extent - 6)) / 12);
      const side = i % 4 < 2;
      const [x, z] = side ? map(a, b) : map(b, a);
      const [u, v] = side ? map(a + 0.1, b) : map(b, a + 0.1);
      o.position.set(x, 0.31, z);
      o.rotation.y = Math.atan2(u - x, v - z);
      o.scale.set(
        0.32,
        i < buses ? 0.39 : 0.28,
        i < buses ? 1.48 : i < buses + trucks ? 0.88 : 0.57,
      );
    });
    for (let i = 0; i < vehicles; i++)
      fleet.setColorAt(
        i,
        new T.Color(
          i < buses ? 0xf4b344 : i < buses + trucks ? 0x8e6542 : 0x44708a,
        ),
      );
  }
}
