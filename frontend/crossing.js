import { journeyInfo } from "./journey.js";
import { countryName } from "./country.js";

// All distances and waypoints refer to a particular pair of towns. A route
// between their governments' capitals can run somewhere quite different.
export function traceRoute(state, neighbor, from, world) {
  const controls = state.diplomacy.control;
  const reverse = neighbor.b === from;
  const ids = neighbor.towns.slice();
  const tiles = neighbor.journey.path.slice();
  if (reverse) {
    ids.reverse();
    tiles.reverse();
  }
  const towns = ids.map((i) => state.cities[i].name);
  const countries = ids.map((i) => countryName(state, state.cities[i].nation));
  const points = tiles.map((i) => world.points[i]);
  const nations = new Map(
    controls.claims.map(([tile, city]) => [tile, state.cities[city].nation]),
  );
  const crossings = [];
  const edges = new Map();
  for (let i = 1; i < tiles.length; i++) {
    const a = tiles[i - 1],
      b = tiles[i];
    edges.set(a * world.points.length + b, [i - 1, false]);
    edges.set(b * world.points.length + a, [i - 1, true]);
  }
  for (const [a, b, lo, hi] of controls.cuts) {
    if (lo !== hi) continue;
    const segment = edges.get(a * world.points.length + b);
    if (!segment) continue;
    const [i, backwards] = segment;
    crossings.push({
      i,
      t: backwards ? 1 - lo / 10000 : lo / 10000,
      pair: [nations.get(tiles[i]), nations.get(tiles[i + 1])],
    });
  }
  crossings.sort((a, b) => a.i - b.i);
  const borders = crossings.map(({ pair }) =>
    pair.map((i) => countryName(state, i)).join(" → "),
  );
  const { journey } = neighbor;
  const terrain = journeyInfo(journey, "contact").terrain;
  const tolls = (journey.tolls || []).map(
    ([id, pct]) => countryName(state, id) + " " + pct + "%",
  );
  const denied = (journey.denied || [])
    .filter(([id]) => id === from)
    .map(([, id]) => countryName(state, id));
  const effects = ["contact", "trade", "military"].map(
    (k) => journeyInfo(journey, k).effect,
  );
  if (denied.length) effects[2] = "Army passage denied by " + denied.join(", ");
  const peak = Math.max(...points.map((p) => p[3]));
  return {
    towns,
    countries,
    tiles,
    points,
    crossings,
    borders,
    terrain,
    tolls,
    denied,
    effects,
    peak,
  };
}

export function routePanel(route, n, fmt) {
  const { journey } = n;
  const note = journey.sea
    ? "Either partner can provide ships for trade. An invading army needs its own fleet."
    : journey.river
      ? "Low, connected river valleys speed up travel. Fords slow it down. Steel and infrastructure reduce that cost."
      : journey.mountains
        ? "Climbs and high passes slow transport. Tunnels and avalanche barriers help."
        : "Roads, local infrastructure and transport technology affect travel on this route.";
  const labels = [
    ["Direct", n.km],
    ["By route", journey.km],
    ["Effective", journey.cost],
  ];
  return `<small>${n.border ? "Shared border" : "Nearby"} · ${route.terrain}</small>
    <h2>${route.towns.join(" ↔ ")}</h2>
    ${route.countries && route.countries.join() !== route.towns.join() ? "<small>" + route.countries.join(" ↔ ") + "</small>" : ""}
    <div class="dip-stats trace-km">${labels.map(([label, v]) => `<div><small>${label}</small>${fmt(v)} km</div>`).join("")}</div>
    <p>Effective distance is the equivalent effort on ordinary ground.</p>
    ${route.borders.length ? '<p class="crossings">' + route.borders.map((text) => "◆ " + text).join("<br>") + "</p>" : ""}
    ${journey.works?.length ? "<p>Infrastructure · " + journey.works.join(" · ") + "</p>" : ""}
    ${route.tolls?.length ? "<p>Transit fees · " + route.tolls.join(" · ") + "</p>" : ""}
    <h3>Route effects</h3>
    <div class="route-effects">${route.effects.map((effect) => `<span>${effect}</span>`).join("")}</div>
    ${route.denied?.length ? "<p>Troops must find another route or negotiate military access.</p>" : ""}
    <p>${note}</p>
    <small>Highest point · ${fmt(Math.round(route.peak))} m</small>`;
}

// Project the actual terrain vertices and the political cut along each
// crossed edge, including on tilted views and across the longitude seam.
export function drawTrace(
  ctx,
  w,
  h,
  route,
  point,
  camera,
  normal,
  distance,
  radius,
) {
  ctx.clearRect(0, 0, w, h);
  const path = route.tiles.map((tile, i) => {
    const p = point(tile);
    if (p.dot(normal) < 1 / (1 + distance)) return null;
    p.multiplyScalar(radius(route.points[i][3])).project(camera);
    if (Math.abs(p.z) > 1) return null;
    return [(1 + p.x) * w * 0.5, (1 - p.y) * h * 0.5, p.z];
  });
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    if (!a || !b) continue;
    const sea = route.points[i][3] <= 0 || route.points[i - 1][3] <= 0;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.strokeStyle = "#081b2dd9";
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = sea ? "#7bd9ff" : "#ffda80";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  const dot = (x, y, r, color) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#081b2d";
    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();
  };
  for (let i = 1; i < path.length - 1; i++)
    if (path[i])
      dot(
        path[i][0],
        path[i][1],
        4,
        route.points[i][3] <= 0 ? "#7bd9ff" : "#ffd882",
      );
  for (const { i, t } of route.crossings) {
    const a = path[i],
      b = path[i + 1];
    if (!a || !b) continue;
    // Interpolation in screen space needs the vertices' clip-space w.
    const q0 = camera.projectionMatrix.elements[10] + a[2];
    const q1 = camera.projectionMatrix.elements[10] + b[2];
    const u = (t * q0) / ((1 - t) * q1 + t * q0);
    const x = a[0] + u * (b[0] - a[0]),
      y = a[1] + u * (b[1] - a[1]);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = "#fcfff5";
    ctx.strokeStyle = "#0a2135";
    ctx.lineWidth = 2;
    ctx.fillRect(-5, -5, 10, 10);
    ctx.strokeRect(-5, -5, 10, 10);
    ctx.restore();
  }
  ctx.font = "bold 13px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const [i, site] of [path[0], path.at(-1)].entries()) {
    if (!site) continue;
    const [x, y] = site;
    dot(x, y, 6, i ? "#bbec94" : "#fff0b8");
    const text = route.towns[i];
    const width = ctx.measureText(text).width + 18;
    const above =
      path[0] && path.at(-1) && (i ? path[0][1] >= y : path.at(-1)[1] >= y);
    const ty = y + (above ? -25 : 25);
    ctx.fillStyle = "#071426ef";
    ctx.beginPath();
    ctx.roundRect(x - width / 2, ty - 13, width, 26, 7);
    ctx.fill();
    ctx.fillStyle = "#f3f9ff";
    ctx.fillText(text, x, ty);
  }
  ctx.restore();
}
