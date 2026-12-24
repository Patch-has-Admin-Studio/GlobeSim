// Each physical mesh crossing has a single alignment, shared by the road,
// freight, council and campaign views regardless of travel direction.
import * as T from "./vendor/three.module.js";
import { radius } from "./terrain.js";
const code = (a, b) => Math.min(a, b) * 65536 + Math.max(a, b);
const pct = (n) => Math.round(n * 100) + "%";
const kinds = ["Land", "Pass", "Ford", "Bridge", "Harbor", "Sea lane", "Canal"];
export const loads = (e) => e[4] + e[5] + e[6] + e[8];
export const ratio = (e) => loads(e) / Math.max(1, e[3]);
const label = (e) =>
  e[7] === 0
    ? e[2] & 4
      ? "Railway"
      : e[2] & 1
        ? "Road"
        : "Trail"
    : kinds[e[7]];
const edgeTitle = (e) => label(e) + " · " + e[0] + "–" + e[1];
const kind = (e) =>
  e[2] & 4 ? "Rail" : e[2] & 1 ? "Road" : e[7] >= 4 ? "Shipping" : "Trail";
const atlas = new WeakMap();
function neighbors(world) {
  let graph = atlas.get(world);
  if (graph) return graph;
  const near = world.points.map(() => new Set());
  for (const [a, b, c] of world.faces) {
    near[a].add(b).add(c);
    near[b].add(a).add(c);
    near[c].add(a).add(b);
  }
  graph = { near, cache: new Map() };
  atlas.set(world, graph);
  return graph;
}
// Sample the two triangles on either side of a route. A small local search
// balances grade, side slopes, bends and water avoidance. The simulation uses
// the coarser tile path for distances, travel limits and border permissions.
export function alignment(world, u, v, rail = false) {
  if (u > v) return alignment(world, v, u, rail).slice().reverse();
  const { near, cache } = neighbors(world),
    key = code(u, v) * 2 + Number(rail);
  if (cache.has(key)) return cache.get(key);
  const p = world.points,
    a = p[u],
    b = p[v],
    seas = a[3] <= 0 || b[3] <= 0;
  const left = new T.Vector3(...a).cross(new T.Vector3(...b)).normalize();
  const sides = [a, b];
  for (const k of near[u])
    if (near[v].has(k))
      sides[left.dot(new T.Vector3(...p[k])) < 0 ? 0 : 1] = p[k];
  const length = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const N = 22,
    R = 5,
    span = rail ? 0.021 : 0.033;
  let prior = new Map([[0, { cost: 0, h: a[3], step: 0 }]]),
    walk = [];
  for (let i = 1; i <= N; i++) {
    const t = i / N,
      taper = Math.min(1, Math.min(i, N - i) / 5),
      next = new Map();
    for (let j = -R; j <= R; j++) {
      if (i === N && j !== 0) continue;
      const off = j * span * taper;
      const s = sides[off < 0 ? 0 : 1],
        mix = Math.abs(off) / 0.866;
      const base = a[3] * (1 - t) + b[3] * t;
      const ground = base + mix * (s[3] - (a[3] + b[3]) * 0.5);
      const peak = Math.min(
        230,
        35 + Math.abs(a[3] - b[3]) * 0.11 + Math.max(0, base) * 0.04,
      );
      const surface = seas
        ? base
        : ground +
          Math.sin(t * Math.PI) *
            peak *
            (Math.cos(11 * t + 0.37 * u + off * 12) +
              0.54 * Math.cos(16 * t + 0.29 * v - off * 15));
      const cross =
        seas && a[3] <= 0 && b[3] <= 0 ? ground > 0 : !seas && ground <= 0;
      if (cross && j !== 0) continue;
      const contour =
        (seas ? 0.075 : 0.114) *
        Math.sin(t * Math.PI) *
        Math.sin(t * 6.29 + u * 0.22 + v * 0.47);
      let best;
      for (let k = j - 2; k <= j + 2; k++) {
        const from = prior.get(k);
        if (!from) continue;
        const delta = j - k;
        const grade = (surface - from.h) / Math.max(65, peak);
        const cost =
          from.cost +
          (seas ? 0 : grade * grade * 0.47) +
          (delta - from.step) ** 2 * (rail ? 0.099 : 0.065) +
          delta ** 2 * 0.031 +
          (off - contour) ** 2 * (rail ? 32 : 19) +
          Math.max(0, ground - base) * 0.0015;
        if (!best || cost < best.cost)
          best = { cost, h: surface, prev: k, off, step: delta };
      }
      if (best) next.set(j, best);
    }
    walk.push(next);
    prior = next;
  }
  let j = 0;
  const offsets = [0];
  for (let i = N - 1; i >= 0; i--) {
    const o = walk[i].get(j);
    offsets[i + 1] = o.off;
    j = o.prev;
  }
  const points = offsets.map((d, i) => {
    const t = i / N,
      shift =
        i === 0 || i === N ? 0 : (offsets[i - 1] + 2 * d + offsets[i + 1]) / 4;
    const xyz = new T.Vector3(...a)
      .lerp(new T.Vector3(...b), t)
      .addScaledVector(left, shift * length)
      .normalize();
    return xyz.multiplyScalar(radius(a[3] * (1 - t) + b[3] * t));
  });
  cache.set(key, points);
  return points;
}
const lookup = new WeakMap();
export function graph(s) {
  if (!s.network) return null;
  if (lookup.has(s)) return lookup.get(s);
  const byTile = new Map(),
    edges = new Map(),
    busy = [],
    names = new Map(),
    through = new Map(),
    ports = new Set();
  for (const [i, c] of s.cities.entries())
    if (c.n) {
      names.set(c.tile, c.name);
      if (s.corridors?.towns[i]?.port) ports.add(c.tile);
    }
  for (const e of s.network.edges) {
    edges.set(code(e[0], e[1]), e);
    for (const v of [e[0], e[1]]) {
      if (!byTile.has(v)) byTile.set(v, []);
      byTile.get(v).push(e);
    }
    if (ratio(e) >= 0.85) busy.push(e);
  }
  const sites = new Map(
    (s.land?.sites ?? []).map((d) => [
      d[0],
      ["Farm", "Mine", "Fort", "Timber camp"][d[3]],
    ]),
  );
  const scheduled = new Map(s.routes.map((r) => [r.a + "/" + r.b, r]));
  const trips =
    s.network.trips?.map(([a, b, km, cost, path, type, load]) => {
      const next = type < 2 ? scheduled.get(a + "/" + b) : null;
      const from =
        type === 4 ? `${sites.get(a) ?? "District"} · ${a}` : s.cities[a].name;
      return {
        a,
        b,
        load,
        type,
        from,
        status: [
          next?.status ?? "Trade",
          "Industrial freight",
          "Military supply",
          "Reinforcements",
          "Rural delivery",
        ][type],
        journey: { km, cost, path },
        next: next?.journey,
        flows: type === 0 ? (next?.flows ?? []) : [],
      };
    }) ?? s.routes;
  for (const r of trips) {
    const p = r.journey?.path ?? [];
    for (let j = 1; j < p.length; j++) {
      const key = code(p[j - 1], p[j]);
      if (!through.has(key)) through.set(key, []);
      through.get(key).push(r);
    }
  }
  for (const list of through.values()) list.sort((a, b) => b.load - a.load);
  busy.sort((a, b) => ratio(b) - ratio(a));
  const data = { byTile, edges, busy, names, ports, through, trips };
  lookup.set(s, data);
  return data;
}
export function roadGuide(s) {
  const g = graph(s);
  if (!g) return "<p>Traffic was not recorded for this year.</p>";
  const examples = new Map();
  for (const r of g.trips) {
    if (!r.journey?.path?.length) continue;
    const score = Math.min(r.journey.path.length, 10) * Math.sqrt(r.load ?? 1);
    if (score > (examples.get(r.type)?.score ?? 0))
      examples.set(r.type, { score, r });
  }
  return `<div class="road-report"><h2>Transport</h2><div class="road-key"><span>Road</span><span>Rail</span><span>Sea</span><span>Overload</span></div>
 <p>Tap a route to follow shipments, see capacity or inspect a crossing. Each load is a share of yearly transport demand. Farms, merchants and armies compete for space.</p>
 ${examples.size ? `<details><summary>Follow a shipment · ${examples.size} types</summary>${Array.from(examples.values(), (x) => tripButton(x.r, s)).join("")}</details>` : ""}
 <h3>Busy links · ${g.busy.length}</h3>${
   g.busy
     .slice(0, 10)
     .map((e) => roadButton(e, g))
     .join("") || "<p>No links above 85% of capacity.</p>"
 }</div>`;
}
function tripButton(r, s) {
  return `<button class="row" data-action="traceway-${r.a}-${r.b}-${r.type ?? 0}"><small>${r.status} · ${r.load ?? 0} loads · ${distanceLabel(r)}</small>${r.from ?? s.cities[r.a].name} → ${s.cities[r.b].name}</button>`;
}
function roadButton(e, g) {
  const a = g.names.get(e[0]),
    b = g.names.get(e[1]);
  return `<button class="row road-row" data-action="way-${e[0]}-${e[1]}"><small>${label(e)} · ${pct(ratio(e))} of capacity</small>${a || "Region " + e[0]} ↔ ${b || "Region " + e[1]}</button>`;
}
export function roadSummary(s, tile, approaches = false) {
  const g = graph(s),
    around = g?.byTile.get(tile);
  if (!around) return "";
  return `<details class="road-report"><summary>Transport · ${around.length} connections</summary>${approaches ? '<button data-action="approaches">View approaches</button>' : ""}${around.map((e) => roadButton(e, g)).join("")}</details>`;
}
export function roadDetail(s, a, b) {
  const g = graph(s),
    key = code(a, b),
    e = g?.edges.get(key);
  if (!e) return "<p>This connection is no longer in use.</p>";
  const flow = g.through.get(key) ?? [],
    wars = s.wars.filter(
      (w) =>
        flow.some((r) => r.type === 2 && r.a === w.sides[0]) ||
        uses(w.journey?.path, key) ||
        w.line?.trains?.some((c) => uses(c.path, key)),
    );
  const hub = (t) => g.names.get(t) ?? "Region " + t;
  const jam = ratio(e) > 1;
  return `<div class="road-report"><small>${edgeTitle(e)} · ${kind(e)}</small>
 <h2>${hub(a)} ↔ ${hub(b)}</h2>
 <div class="road-meter ${jam ? "jam" : ""}"><b>${loads(e)} / ${e[3]} loads</b><strong>${pct(ratio(e))}</strong><progress value="${Math.min(1, ratio(e))}" max="1"></progress>
 <p>${e[4]} trade · ${e[6]} rural · ${e[5]} military · ${e[8]} backlog</p></div>
 <p>${jam ? "Over capacity. Deliveries slow down and travelers may take a detour next year." : "Space remains for passing traffic."} ${["", "Steep terrain limits throughput.", "A bridge would remove the ford penalty.", "The bridge carries traffic over the river.", "Port facilities speed up loading.", "Ships can share this route.", "Canal access shortens the passage."][e[7]]}</p>
 <div class="grid">${[a, b].map((t) => `<button data-action="go${t}">Visit ${hub(t)}</button>`).join("")}</div>
 <h3>Routes through here · ${flow.length}</h3>
 ${flow.map((r) => tripButton(r, s)).join("")}
 ${wars.map((w) => `<button data-action="war${w.sides[0]}">${s.cities[w.sides[0]].name} × ${s.cities[w.sides[1]].name} · Campaign ↗</button>`).join("")}
 ${!flow.length && !wars.length ? "<p>Local traffic and infrastructure only.</p>" : ""}
 <button data-action="map-Transport">All bottlenecks</button></div>`;
}
const distanceLabel = (r) =>
  `${r.journey.km} km` +
  (r.journey.cost ? ` · ${r.journey.cost} km effective` : "");
const uses = (path, key) =>
  path?.some((v, i) => i > 0 && code(path[i - 1], v) === key);
export function routeDetail(s, a, b, type = 0) {
  const g = graph(s),
    r = g?.trips.find((r) => r.a === a && r.b === b && (r.type ?? 0) === type),
    path = r?.journey?.path;
  if (!g || !path) return "<p>Route suspended.</p>";
  const parts = path
    .slice(1)
    .map((v, k) => g.edges.get(code(path[k], v)))
    .filter(Boolean);
  const limiting = parts.reduce(
    (a, b) => (!a || ratio(a) < ratio(b) ? b : a),
    null,
  );
  return `<div class="road-report"><h2>${r.from ?? s.cities[a].name} → ${s.cities[b].name}</h2>
 ${r.next && r.next.path.join() !== path.join() ? `<article class="border-story">Planned detour · ${r.next.km} km through ${r.next.path.length} regions. The highlighted route carried the recorded traffic.</article>` : ""}
<p>${r.status} · ${r.load ?? 0} loads · ${distanceLabel(r)}</p>
 <p>${
   r.flows
     .map((n, i) =>
       Math.abs(n) > 0.0001
         ? `${["Food", "Timber", "Ore", "Salt", "Luxuries"][i]} ${n > 0 ? "→" : "←"} ${Math.abs(n).toFixed(2)}`
         : "",
     )
     .filter(Boolean)
     .join(" · ") ||
   [
     "No local goods exchanged this year.",
     "Firms share these links with merchants and rural deliveries.",
     "The army depends on open military passage and available supplies.",
     "Replacements carry stores from their home town. Blocked columns are recalled.",
     "This district depends on its connection to town for supplies and continued control.",
   ][type]
 }</p>
 ${parts.length > 1 && limiting ? "<h3>Busiest stretch</h3>" + roadButton(limiting, g) : ""}
 <h3>Journey · ${parts.length} ${parts.length === 1 ? "link" : "links"}</h3>${parts.map((e) => roadButton(e, g)).join("")}
 ${type === 4 ? `<button data-action="go${a}">Visit region ${a}</button>` : ""}
 <button data-action="realm-corridors-${type === 4 ? b : a}">Public works · ${s.cities[type === 4 ? b : a].name}</button></div>`;
}
export function roadKey(a, b) {
  return code(a, b);
}

function location(path, f) {
  const j = Math.max(0, Math.min(path.length - 1.00001, f * (path.length - 1))),
    i = Math.floor(j),
    a = path[i],
    b = path[i + 1];
  if (!a || !b) return null;
  return [
    a[0] + (b[0] - a[0]) * (j - i),
    a[1] + (b[1] - a[1]) * (j - i),
    Math.atan2(b[1] - a[1], b[0] - a[0]),
  ];
}
function vehicle(ctx, path, f, ship, rail, army) {
  const p = location(path, f);
  if (!p) return;
  ctx.save();
  ctx.translate(...p.slice(0, 2));
  ctx.rotate(p[2]);
  ctx.fillStyle = "#132938";
  ctx.fillRect(-5, -2.3, 10, 4.6);
  ctx.fillStyle = army
    ? "#e89770"
    : ship
      ? "#daffff"
      : rail
        ? "#ffe29b"
        : "#fff4cd";
  ctx.fillRect(-4, -1.5, 8, 3);
  if (ship) {
    ctx.beginPath();
    ctx.moveTo(4, -1.5);
    ctx.lineTo(7, 0);
    ctx.lineTo(4, 1.5);
    ctx.fill();
  }
  ctx.fillStyle = "#512c27";
  ctx.fillRect(-0.5, -1.65, 1.4, 3.3);
  ctx.restore();
}
export function transportMap() {
  let hits = [];
  function pick(x, y) {
    let best = 11,
      edge;
    for (const [e, path] of hits)
      for (let j = 1; j < path.length; j++) {
        const [a, b] = path[j - 1],
          [u, v] = path[j],
          dx = u - a,
          dy = v - b;
        const t = Math.max(
          0,
          Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1)),
        );
        const d = Math.hypot(x - a - t * dx, y - b - t * dy);
        if (d < best) {
          best = d;
          edge = e;
        }
      }
    return edge;
  }
  function frame(s, world, camera, normal, z, selection, mobile, labels = []) {
    const g = graph(s);
    hits = [];
    if (!g || !g.edges.size || z < 0.006) return null;
    const focus = new Set();
    for (let i = 1; i < (selection?.length || 0); i++)
      focus.add(code(selection[i - 1], selection[i]));
    const memo = new Map(),
      centers = new Map(),
      v = new T.Vector3(),
      horizon = 1 / (1 + z);
    function project(p) {
      if (p.dot(normal) < horizon) return null;
      v.copy(p).project(camera);
      return [(1 + v.x) * innerWidth * 0.5, (1 - v.y) * innerHeight * 0.5];
    }
    function center(i) {
      if (centers.has(i)) return centers.get(i);
      const a = world.points[i],
        p = project(v.set(a[0], a[1], a[2]).multiplyScalar(radius(a[3])));
      centers.set(i, p);
      return p;
    }
    function segment(a, b) {
      if (a > b) return segment(b, a).slice().reverse();
      const id = code(a, b);
      if (memo.has(id)) return memo.get(id);
      const u = center(a),
        w = center(b);
      if (!u || !w) return [null, null];
      const line =
        Math.hypot(w[0] - u[0], w[1] - u[1]) < 14
          ? [u, w]
          : alignment(world, a, b, Boolean(g.edges.get(id)?.[2] & 4)).map(
              project,
            );
      memo.set(id, line);
      return line;
    }
    function follow(tiles) {
      const out = [];
      for (let j = 1; j < tiles.length; j++)
        out.push(...segment(tiles[j - 1], tiles[j]).slice(j === 1 ? 0 : 1));
      return out;
    }
    function draw(ctx, time, mode, selected) {
      if (z > (mode === "Transport" ? 2.9 : 1.12)) return;
      const strong = mode === "Transport" || mode === "Trade",
        close = z < 0.28,
        show = strong || close;
      const stops = new Set(),
        marks = [],
        trains = [],
        queues = [];
      ctx.save();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      for (const e of s.network.edges) {
        const [a, b, flags] = e,
          highlight = focus.has(code(a, b)),
          water = e[7] >= 4,
          rail = !!(flags & 4) && !water,
          major = rail || loads(e) > 95 || !!(flags & 8);
        if (
          !highlight &&
          ((z > 0.45 && !major) || (z > 0.18 && !flags && !strong))
        )
          continue;
        const u = center(a),
          v = center(b);
        if (
          !u ||
          !v ||
          Math.max(u[0], v[0]) < -150 ||
          Math.max(u[1], v[1]) < -150 ||
          Math.min(u[0], v[0]) > innerWidth + 150 ||
          Math.min(u[1], v[1]) > innerHeight + 150
        )
          continue;
        const path = segment(a, b);
        if (path.some((p) => !p)) continue;
        if (mode === "Transport" || mode === "Trade") hits.push([e, path]);
        const built = !!(flags & 1) || rail,
          hot = ratio(e) > 1;
        const width = highlight
          ? 4.2
          : Math.min(1, Math.max(0.36, 0.16 / z)) *
            (rail ? 3.4 : built ? 2.8 : water ? 1.8 : 1.4) *
            (strong ? 1 : 0.76);
        ctx.globalAlpha = highlight
          ? 1
          : focus.size
            ? 0.39
            : strong
              ? 0.97
              : show
                ? 0.78
                : 0.48;
        ctx.beginPath();
        ctx.moveTo(...path[0]);
        for (let i = 1; i < path.length - 1; i++)
          ctx.quadraticCurveTo(
            ...path[i],
            (path[i][0] + path[i + 1][0]) * 0.5,
            (path[i][1] + path[i + 1][1]) * 0.5,
          );
        ctx.lineTo(...path.at(-1));
        ctx.setLineDash([]);
        if ((built || strong || highlight) && z < 0.6) {
          ctx.strokeStyle = highlight ? "#073c4d" : "#252618a0";
          ctx.lineWidth = width + (highlight ? 4 : 1.7);
          ctx.stroke();
        }
        ctx.lineWidth = width;
        ctx.strokeStyle = highlight
          ? "#72fff3"
          : strong && hot
            ? "#ff684b"
            : water
              ? "#8ce6ff"
              : rail
                ? "#eee8d6"
                : built
                  ? "#ffd188"
                  : "#e7c697";
        if (!highlight && (water || !built))
          ctx.setLineDash(water ? [6, 5] : [2, 3]);
        ctx.stroke();
        if (rail && close) {
          ctx.strokeStyle = "#403c36";
          ctx.lineWidth = width * 0.6;
          ctx.setLineDash([3.6, 2.4]);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        if (close && strong && e[7] === 3) marks.push(path);
        if (close && strong && hot) queues.push([e, path]);
        if (show && z < 0.36 && loads(e) > 1) {
          const period = rail ? 5500 : water ? 9900 : 7500;
          let fraction = s.speed
            ? (time / period) * (hot ? 1 / ratio(e) : 1)
            : 0.46;
          const t = (fraction + ((a * 7 + b * 11) % 101) / 101) % 1;
          trains.push([path, t, water, rail, e[5] > e[4]]);
        }
        stops.add(a);
        stops.add(b);
      }
      ctx.globalAlpha = 1;
      for (const path of marks) {
        const [x, y, heading] = location(path, 0.5);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(heading);
        ctx.fillStyle = "#172b3e";
        ctx.fillRect(-7, -4, 14, 8);
        ctx.fillStyle = "#ffedb8";
        ctx.fillRect(-7, -1.6, 14, 3.2);
        for (const t of [-6, 4]) ctx.fillRect(t, -5, 2, 10);
        ctx.restore();
      }
      for (const [path, f, water, rail, army] of trains) {
        vehicle(ctx, path, f, water, rail, army);
        if (rail && close) {
          const delta =
            11 /
            (Math.hypot(
              path.at(-1)[0] - path[0][0],
              path.at(-1)[1] - path[0][1],
            ) || 1);
          for (let i = 1; i < 4 && f > i * delta; i++)
            vehicle(ctx, path, f - i * delta, false, true, army);
        }
      }
      if (show && z < 0.32)
        for (const id of stops) {
          const [x, y] = center(id),
            port = g.ports.has(id),
            junction = g.byTile.get(id).length > 2;
          if (!port && !junction && !g.names.has(id)) continue;
          ctx.save();
          ctx.translate(x, y);
          ctx.beginPath();
          ctx.arc(0, 0, port ? 6 : g.names.has(id) ? 4 : 2.8, 0, 2 * Math.PI);
          ctx.fillStyle = port ? "#0b5063" : "#382d21";
          ctx.fill();
          ctx.strokeStyle = port ? "#a9f4ff" : "#ffe5ab";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          if (port) {
            ctx.beginPath();
            ctx.moveTo(0, -4);
            ctx.lineTo(0, 3);
            ctx.moveTo(-3, -1);
            ctx.lineTo(3, -1);
            ctx.moveTo(-3, 1);
            ctx.quadraticCurveTo(0, 5, 3, 1);
            ctx.stroke();
          }
          ctx.restore();
        }
      if (selection?.length) {
        for (const i of [selection[0], selection.at(-1)]) {
          const p = center(i);
          if (!p) continue;
          ctx.beginPath();
          ctx.arc(...p, 6, 0, Math.PI * 2);
          ctx.fillStyle = "#082f40";
          ctx.fill();
          ctx.strokeStyle = "#76fff0";
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
      if (strong && close) {
        ctx.font = "bold 11px system-ui";
        ctx.textAlign = "center";
        const used = [];
        queues.sort(([a], [b]) => ratio(b) - ratio(a));
        for (const [e, p] of queues) {
          const [x, y] = location(p, 0.57);
          if (
            labels.some(
              ([a, b, r, h]) =>
                Math.abs(x - a) < r + 42 && y > b - h - 11 && y < b + 11,
            ) ||
            used.some(
              ([a, b]) => Math.abs(a - x) < 88 && Math.abs(b - y) < 35,
            ) ||
            y < 65 ||
            y > innerHeight - 80 ||
            x < 22 ||
            x > innerWidth - 22
          )
            continue;
          used.push([x, y]);
          const text = (e[7] && z < 0.14 ? label(e) + " " : "") + pct(ratio(e)),
            w = ctx.measureText(text).width + 14;
          ctx.beginPath();
          ctx.roundRect(x - w / 2, y - 9, w, 18, 5);
          ctx.fillStyle = "#5a221dee";
          ctx.fill();
          ctx.fillStyle = "#ffcdaf";
          ctx.fillText(text, x, y + 4);
          if (used.length >= (mobile ? 4 : 10)) break;
        }
      }
      ctx.restore();
    }
    return { draw, follow, segment, center };
  }
  return { frame, pick };
}
