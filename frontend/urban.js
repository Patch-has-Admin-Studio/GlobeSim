// Logical street addresses remain on a 12-unit grid. Geometry, agents and
// freight all sample the same terrain-dependent map of those addresses.
const clamp = (v) => Math.max(0, Math.min(1, v));
function noise(x, z, key) {
  let n =
    Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ Math.imul(key, 83492791);
  n = Math.imul(n ^ (n >>> 15), 2246822519);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}
export function urbanPlan(c, detail, blocks) {
  const t = detail.tile,
    coast = detail.zone === "Coast",
    alpine = detail.zone === "Highlands",
    dry = t.rain < 0.32;
  const edge = 12 * blocks,
    seed = c.tile,
    phase = noise(9, 1, seed) * 6.28;
  // Anchors on the perimeter keep the mine, bridge, port and railway
  // approaches aligned. The valley's long axis follows the local river.
  const cross = t.river ? 0.87 : alpine ? 0.76 : coast ? 0.38 : 0.59;
  const length = alpine ? 0.73 : coast ? 0.94 : t.river ? 0.41 : 0.61;
  function map(x, z) {
    if (Math.abs(x) >= edge || Math.abs(z) >= edge) return [x, z];
    const bank =
      clamp((edge - Math.abs(x)) / 22) * clamp((edge - Math.abs(z)) / 22);
    const bendX = t.river
      ? Math.sin(z * 0.061) * 2.6 + Math.sin(z * 0.22) * 0.48
      : (Math.sin(z * 0.068 + phase) * 2.4 +
          Math.sin(z * 0.144 - phase) * 0.46) *
        cross;
    const bendZ =
      (Math.sin(x * 0.07 - phase) * 2.1 + Math.sin(x * 0.139 + phase) * 0.41) *
      length;
    return [x + bank * bendX * clamp((Math.abs(x) - 2) / 17), z + bank * bendZ];
  }
  // Let the outer blocks give way to woodlots and lanes. Keep through
  // streets and port approaches at their original addresses for commuters.
  function fringe(x, z) {
    if (blocks < 4) return 0;
    const a = Math.atan2(z, x);
    const limit =
      0.94 +
      0.072 * Math.sin(3 * a + phase) +
      0.045 * Math.sin(7 * a - phase) +
      (coast ? (0.085 * z) / edge : 0) -
      (t.river ? (0.07 * x) / edge : 0);
    return clamp((Math.hypot(x, z) / edge - limit + 0.065) * 8);
  }
  const lots = [],
    parks = [];
  for (let i = -blocks; i < blocks; i++)
    for (let j = -blocks; j < blocks; j++) {
      const x = 12 * i + 6,
        z = 12 * j + 6,
        distance = Math.hypot(x, z),
        key = noise(i, j, seed);
      const square = i === 0 && j === -1 && blocks > 1;
      const valley = alpine ? Math.sin(z * 0.045 + phase) * 0.23 : 0;
      const radial = Math.hypot(x / edge + valley, z / edge);
      const slope = alpine && radial > 0.72 && key < 0.33;
      const outer = fringe(x, z);
      if (outer > 0 && outer > key) {
        parks.push({ x, z, kind: "woodlot" });
        continue;
      }
      const green =
        blocks > 2 &&
        distance > 17 &&
        (key < 0.065 || radial > 1.2 + key * 0.1 || slope);
      if (square || green) {
        parks.push({
          x,
          z,
          kind: square ? "square" : slope ? "ridge" : dry ? "oasis" : "grove",
        });
        continue;
      }
      for (let u = -1; u <= 1; u++)
        for (let v = -1; v <= 1; v++) {
          if (!u && !v && (distance < 15 || key < 0.4)) {
            parks.push({ x, z, kind: "court" });
            continue;
          }
          const gx = x + u * 3.5,
            gz = z + v * 3.5;
          const noiseAtLot = noise(gx * 2, gz * 2, seed);
          const bank = t.river
            ? gx - Math.sin(gz * 0.061) * 2.6 - Math.sin(gz * 0.22) * 0.63
            : 0;
          const charge = (coast ? -gz * 0.26 : 0) + bank * 0.27;
          // Through roads fill in first. River crossings draw activity onto
          // the east-west axis, port traffic onto the north-south axis.
          const approach = Math.min(
            Math.abs(gx) * (t.river ? 1.3 : 1),
            Math.abs(gz) * (coast ? 1.3 : 1),
          );
          const corridor =
            Math.min(13, distance * 0.26) * Math.exp(-approach / 5);
          // Earlier settlements cluster along the water, later ones
          // follow the easier passes rather than a perfectly round rim.
          const score =
            Math.hypot(gx + valley * edge, gz) +
            charge -
            corridor +
            (key - 0.5) * Math.min(distance * 0.26, 8) +
            noiseAtLot * 0.45;
          lots.push({ gx, gz, score, jitter: (noiseAtLot - 0.5) * 0.12 });
        }
    }
  lots.sort((a, b) => a.score - b.score);
  const count =
    detail.city.district.counts?.reduce((a, b) => a + b, 0) ?? lots.length;
  const developed = new Set();
  const address = (x, z) => Math.floor(x / 12) * 128 + Math.floor(z / 12);
  for (const { gx, gz } of lots.slice(0, count)) developed.add(address(gx, gz));
  if (blocks > 1) developed.add(address(6, -6));
  const urban = (x, z) =>
    developed.has(address(x - 0.1, z - 0.1)) ||
    developed.has(address(x + 0.1, z - 0.1)) ||
    developed.has(address(x - 0.1, z + 0.1)) ||
    developed.has(address(x + 0.1, z + 0.1));
  return {
    map,
    fringe,
    urban,
    lots,
    parks,
    coast,
    alpine,
    dry,
    seed,
    edge,
    phase,
  };
}

// Keep the first service of each kind near the historic core for tours.
// Place the remaining workshops and depots near the industrial approaches,
// and farms along the river. Never change the simulation's facility totals.
export function zoneLots(lots, types, sites) {
  const start = Math.min(15, types.length);
  const tail = lots.splice(start, types.length - start);
  const targets = {
    2: sites.ore || sites.timber,
    4: sites.farm,
    7: sites.fish || sites.timber,
    13: sites.shipyard,
  };
  const unassigned = types.slice(start);
  for (const k of [13, 2, 4, 7]) {
    const target = targets[k];
    if (!target || !unassigned.includes(k)) continue;
    const cost = (l) => (l.gx - target.x) ** 2 + (l.gz - target.z) ** 2;
    tail.sort((a, b) => cost(b) - cost(a));
    for (let j = 0; j < unassigned.length; j++)
      if (unassigned[j] === k) lots[j + start] = tail.pop();
  }
  tail.sort((a, b) => b.score - a.score);
  for (let j = 0; j < unassigned.length; j++)
    if (!targets[unassigned[j]]) lots[j + start] = tail.pop();
  lots.length = types.length;
}

export function layoutLot(plan, l) {
  const { gx, gz } = l,
    [x, z] = plan.map(gx, gz);
  const dx = Math.round(gx / 12) * 12 - gx,
    dz = Math.round(gz / 12) * 12 - gz;
  const front =
    Math.abs(dx) < Math.abs(dz)
      ? (Math.sign(dx) * Math.PI) / 2
      : dz < 0
        ? Math.PI
        : 0;
  const [fx, fz] = plan.map(gx + Math.sin(front), gz + Math.cos(front));
  return {
    x,
    z,
    street: [gx, gz, front],
    yaw: Math.atan2(fx - x, fz - z) + l.jitter,
  };
}

export function drawRoads(plan, modern, box, approaches = []) {
  const entries = approaches.filter((r) => !r.rail).map((r) => r.points[0]);
  const { map, edge, alpine, dry } = plan;
  const street = modern
    ? 0x464a4c
    : dry
      ? 0xba9060
      : alpine
        ? 0x9b9481
        : 0xae9571;
  const seg = (a, b, width, y, h, col, overlap) => {
    const dx = b[0] - a[0],
      dz = b[1] - a[1];
    box(
      (a[0] + b[0]) / 2,
      y,
      (a[1] + b[1]) / 2,
      width,
      h,
      Math.hypot(dx, dz) + overlap,
      col,
      Math.atan2(dx, dz),
    );
  };
  const end = edge + 6;
  for (let i = -edge; i <= edge; i += 12) {
    for (let side = 0; side < 2; side++) {
      const p = (q) => (side ? map(i, q) : map(q, i));
      const width = i === 0 ? 1.4 : i % 36 === 0 ? 1.24 : 1.13;
      let a = p(-end);
      for (let q = -end + 6; q <= end; q += 6) {
        const b = p(q);
        const x = side ? i : q - 3,
          z = side ? q - 3 : i;
        const access = entries.some(([u, , v]) =>
          side ? u === i && z * v >= 0 : v === i && x * u >= 0,
        );
        // Avoid building an empty street grid through every woodland.
        if (
          i !== 0 &&
          !access &&
          !plan.urban(x, z) &&
          !plan.urban(...(side ? [x, z - 6] : [x - 6, z])) &&
          !plan.urban(...(side ? [x, z + 6] : [x + 6, z]))
        ) {
          a = b;
          continue;
        }
        const lane =
          !access && i !== 0 && (!plan.urban(x, z) || plan.fringe(x, z) > 0.56);
        seg(
          a,
          b,
          lane ? 0.56 : width,
          0.055,
          0.11,
          lane ? (dry ? 0xbf9e6a : 0x8a8254) : street,
          0.14,
        );
        if (modern && !lane) seg(a, b, 0.038, 0.119, 0.01, 0xe0ca90, -1.8);
        a = b;
      }
    }
  }
}
export function drawParks(plan, add, detail, landmark) {
  const { map, parks, alpine, dry, seed } = plan;
  const box = (...args) => add("box", ...args);
  const ornament =
    detail.city.district.material === "Stone" ? 0xd5cdc0 : 0xd0ad78;
  const paving = dry ? 0xc19e70 : alpine ? 0xa59d8c : 0xc4ae8b;
  const green = dry ? 0x998657 : alpine ? 0x657456 : 0x688754;
  const wet = detail.tile.river || detail.tile.rain > 0.35;
  function tree(x, z, h, shade) {
    add("round", x, 0.28 * h, z, 0.1, 0.56 * h, 0.1, 0x604732);
    const canopy = alpine ? "tree" : "crown";
    add(
      canopy,
      x,
      0.76 * h,
      z,
      h * 0.59,
      h * (alpine ? 0.95 : 0.64),
      h * 0.6,
      shade > 0.55 ? 0x376442 : 0x547633,
    );
    if (!alpine)
      add(
        canopy,
        x + h * 0.11,
        0.87 * h,
        z + 0.12,
        h * 0.43,
        h * 0.42,
        h * 0.48,
        shade > 0.55 ? 0x50804d : 0x789444,
      );
  }
  for (const { x: gx, z: gz, kind } of parks) {
    const [x, z] = map(gx, gz);
    if (kind === "woodlot" || !plan.urban(gx, gz)) {
      const count = dry ? 4 : 10;
      for (let i = 0; i < count; i++) {
        const u = noise(gx + i, gz, seed),
          v = noise(gx, gz - i - 1, seed);
        const [a, b] = map(gx + 8.6 * (u - 0.5), gz + 8.6 * (v - 0.5));
        tree(a, b, 1.1 + v * 1.9, u);
      }
      continue;
    }
    if (kind === "court") {
      box(x, 0.048, z, 3.02, 0.09, 3.02, green);
      tree(x - 0.47, z + 0.3, 1.55, noise(gx, gz, seed));
      box(x + 0.66, 0.16, z - 0.42, 0.32, 0.22, 1.36, 0x815336);
      continue;
    }
    if (kind === "square") {
      // Stone bands and a stepped basin mark the old meeting ground.
      box(x, 0.045, z, 9.15, 0.08, 9.15, paving);
      for (const s of [-1, 1]) {
        box(x + 3.39 * s, 0.09, z, 0.14, 0.035, 6.9, ornament);
        box(x, 0.09, z + 3.39 * s, 6.9, 0.035, 0.14, ornament);
        for (const k of [-1, 1]) {
          box(x + s * 3.43, 0.14, z + k * 3.43, 1.38, 0.16, 1.38, green);
          tree(x + s * 3.43, z + k * 3.43, 2.08, k * s);
          box(x + s * 2.64, 0.24, z + k * 1.64, 0.38, 0.28, 1.49, 0x87583d);
        }
      }
      if (landmark) {
        landmark(x, z);
        continue;
      }
      add("round", x, 0.17, z, 3.8, 0.24, 3.8, 0x8a7968);
      add("round", x, 0.34, z, 3.14, 0.22, 3.14, ornament);
      add("round", x, 0.48, z, 2.82, 0.1, 2.82, wet ? 0x479b9f : 0xa87545);
      add("round", x, 1.05, z, 0.54, 1.17, 0.54, ornament);
      add("round", x, 1.64, z, 1.43, 0.18, 1.43, ornament);
      add("rock", x, 2.04, z, 0.66, 0.86, 0.66, 0xb98737);
      continue;
    }
    const ridge = kind === "ridge";
    for (let dx = -3; dx <= 3; dx += 3)
      for (let dz = -3; dz <= 3; dz += 3) {
        const [u, v] = map(gx + dx, gz + dz),
          r = noise(gx + dx, gz + dz, seed);
        box(u, 0.04, v, 3.1, 0.07, 3.1, green);
        if (ridge && r > 0.25)
          add("rock", u, 0.35, v, 2.7, 1.5 + r * 4.4, 2.9, 0x89847b);
        else if (dx && dz) tree(u, v, 1.7 + r * 1.6, r);
        else if (!ridge)
          box(u, 0.09, v, dx ? 3.31 : 0.6, 0.045, dz ? 3.31 : 0.6, paving);
      }
    if (!ridge) add("round", x, 0.135, z, 3, 0.19, 2.75, 0x458888);
  }
}
