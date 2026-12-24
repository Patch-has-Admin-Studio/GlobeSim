// Local lots represent a share of the town totals. Animate a limited number
// of jobs once per visit and leave the finished silhouette in place.
export function works(root, town) {
  let active, started;
  const jobs = [];
  const limit = root.userData.mobile ? 6 : 12;
  const reserved = Math.min(2, town?.vacated?.reduce((n, k) => n + k, 0) ?? 0);
  const progress = (time, id, collapse) => {
    const elapsed = time - (started ??= time) - id * 0.29;
    const t = Math.min(1, Math.max(0, elapsed / (collapse ? 3.8 : 8)));
    return collapse ? t * t : t * t * (3 - 2 * t);
  };
  function begin(lot, collapse = false) {
    if (
      jobs.length >= limit ||
      (!collapse && (!lot.building || jobs.length >= limit - reserved))
    )
      return;
    active = { lot, id: jobs.length, collapse };
    jobs.push(active);
  }
  function end() {
    active = null;
  }
  function attach(mesh, rows) {
    const moving = [];
    rows.forEach(([base, , job], i) => {
      if (job) moving.push({ base, job, i, mat: base.clone() });
    });
    if (!moving.length) return;
    const buffer = mesh.instanceMatrix;
    let finished = false;
    root.userData.effects.push((time) => {
      if (finished) return;
      finished = true;
      buffer.clearUpdateRanges();
      for (const { base, job, i, mat } of moving) {
        const { lot, id, collapse } = job;
        const t = progress(time, id, collapse);
        if (t < 1) finished = false;
        const source = base.elements,
          y = source[13];
        // Lower floors rise before the roof and its ornaments. When clearing
        // an abandoned site, drop the upper walls first and spread debris.
        const stage = Math.min(
          1,
          Math.max(
            0.006,
            (t * 1.38 - (0.38 * y) / Math.max(lot.height, 0.1)) * 3,
          ),
        );
        const level = collapse
          ? 1 - t * 0.93
          : Math.min(stage, 0.22 + 0.78 * t);
        for (const k of [1, 5, 9, 13]) mat.elements[k] = source[k] * level;
        if (collapse) {
          mat.elements[12] = source[12] + (source[12] - lot.x) * 0.32 * t;
          mat.elements[13] += 0.13 * t;
          mat.elements[14] = source[14] + (source[14] - lot.z) * 0.32 * t;
        }
        mesh.setMatrixAt(i, mat);
        buffer.addUpdateRange(i * 16, 16);
      }
      buffer.needsUpdate = true;
    });
  }
  root.userData.jobs = jobs;
  return { begin, end, attach, current: () => active };
}

export function rubble(add, lot, rand, base = 0, ancient = false) {
  const { x, z } = lot;
  const masonry = ancient ? 0xa49579 : 0x695e55,
    ash = ancient ? 0x76654f : 0x433d3b;
  const piece = (kind, u, y, v, ...rest) =>
    add(kind, x + u, base + y, z + v, ...rest);
  piece("box", 0, 0.12, 0, 2.43, 0.19, 2.21, ash);
  for (const s of [-1, 1]) {
    const h = 0.54 + rand() * 1.21;
    piece("box", s * 1, h * 0.5, -0.31, 0.19, h, 1.34, masonry);
    piece("box", s * 0.67, h * 0.31, -0.9, 0.82, h * 0.62, 0.22, masonry);
    piece(
      "box",
      s * 0.91,
      h * 0.34,
      0.87,
      0.19,
      h * 0.68,
      0.2,
      ash,
      0,
      s * 0.19,
    );
  }
  piece("box", 0, 0.56, -0.3, 2.37, 0.17, 0.21, ash, rand() * 0.43, 0.34);
  for (let i = 0; i < 11; i++)
    piece(
      "rock",
      rand() * 2.3 - 1.15,
      0.24,
      rand() * 2.17 - 1.09,
      0.34 + rand() * 0.31,
      0.19 + rand() * 0.45,
      0.37,
      i % 3 ? masonry : ash,
      rand() * 5,
    );
  lot.ruin = true;
  lot.height = 1.81;
}

// The founding tile seeds the remains. They persist on revisits, with no
// homes or workers added to an extinct city.
export function excavation(root, d, add, rand, y) {
  const site = d.ruin;
  const level =
    site.district?.level ?? Math.min(4, Math.floor((site.era || 0) / 3));
  const palisade = level === 0;
  const stone = palisade ? 0x826146 : 0xb3a48a;
  root.userData.remains = { x: 0, y, z: 0, name: site.name };
  for (const side of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      const x = i * 1.33,
        z = side * 4.11;
      if (!i || rand() < 0.21) continue;
      const h = 0.22 + rand() * (palisade ? 0.86 : 1.95);
      add(
        "box",
        x,
        y + h * 0.5,
        z,
        1.31,
        h,
        0.49,
        stone,
        rand() * 0.17,
        0.07 * side,
      );
      if (i % 2) add("rock", x, y + h, z, 0.89, 0.28, 0.61, 0x747044);
    }
    for (const i of [-1, 1])
      rubble(add, { x: side * 3.25, z: i * 1.84 }, rand, y, true);
  }
  for (let i = 0; i < 3; i++)
    add(
      "box",
      0,
      y + 0.094 + i * 0.17,
      0,
      3.1 - i * 0.36,
      0.19,
      4.4 - i * 0.36,
      stone,
    );
  for (const side of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      const h = palisade ? 0.95 : 1.38 + rand() * (1.3 + 0.29 * level);
      add(
        "round",
        side * 0.87,
        y + 0.5 + h * 0.5,
        i * 1.35,
        0.39,
        h,
        0.39,
        stone,
      );
      add(
        "round",
        side * 0.87,
        y + 0.58 + h,
        i * 1.35,
        0.53,
        0.17,
        0.53,
        stone,
      );
    }
  }
  add(
    "round",
    0,
    y + 0.73,
    0.83,
    0.35,
    1.86,
    0.35,
    stone,
    0.48,
    Math.PI * 0.49,
  );
  for (let i = 0; i < 104 * d.tile.forest; i++) {
    const a = rand() * 6.28,
      r = 2.26 + rand() * 2.58;
    add(
      "crown",
      Math.cos(a) * r,
      y + 0.24,
      Math.sin(a) * r,
      0.59,
      0.41 + rand() * 0.59,
      0.67,
      0x63713a,
    );
  }
}
