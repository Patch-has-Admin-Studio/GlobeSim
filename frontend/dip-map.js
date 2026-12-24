import { drawTrace } from "./crossing.js";
import { radius } from "./terrain.js";
import { journeyInfo } from "./journey.js";
import { capitalIndex, countryName } from "./country.js";

// The same relationships drive the capital-to-capital routes and the local network.
const ink = {
  war: ["#ff7866", "War", []],
  friction: ["#f7b168", "Pressure", [6, 4]],
  defense: ["#65e8cc", "Defense", []],
  commerce: ["#65baff", "Trade", []],
  pact: ["#ceadff", "Pact", [8, 4]],
  covert: ["#ff9dd2", "Covert", [2, 4]],
  union: ["#d7dba0", "Shared group", [2, 6]],
  neighbor: ["#b4da83", "Neighbor", [4, 4]],
  neutral: ["#9fb2cb", "Contact", [2, 5]],
};
const categories = {
  "Border contact": "neighbor",
  "Nearby contact": "neighbor",
  War: "war",
  Alliance: "defense",
  "Joint defense": "defense",
  Protectorate: "defense",
  Vassal: "pact",
  Puppet: "pact",
  "Trade bloc": "commerce",
  "Secret pact": "covert",
  "Proxy support": "covert",
  "Non-aggression": "pact",
  Truce: "pact",
  "Cold war": "friction",
  Sanctions: "friction",
  Rivalry: "friction",
};
const category = (e) => (e.group ? "union" : (categories[e.kind] ?? "neutral"));
const includes = (edge, id) => edge.a === id || edge.b === id;
const partner = (edge, id) => (edge.a === id ? edge.b : edge.a);
const pairKey = (e) => Math.min(e.a, e.b) + "/" + Math.max(e.a, e.b);
function closer({ neighbor: a }, { neighbor: b }) {
  if (!a || !b) return Number(!!b) - Number(!!a);
  return (
    Number(b.border) - Number(a.border) ||
    (a.journey?.km ?? a.km) - (b.journey?.km ?? b.km)
  );
}

export function proximity(edge, cities, focus) {
  const near = edge?.neighbor;
  if (!near) return;
  const [a, b] = near.towns ?? [];
  const first = cities[near.a === focus ? a : b]?.name;
  const second = cities[near.a === focus ? b : a]?.name;
  const trust = edge.kind === "War" ? null : (edge.trust ?? near.trust);
  return {
    reason: near.border ? "Shared border" : "Nearby",
    distance:
      near.km.toLocaleString("en-US") + (near.journey ? " km direct" : " km"),
    towns: first && second ? first + " ↔ " + second : "",
    trust:
      trust == null
        ? ""
        : (edge.trust == null ? "Estimated trust " : "Trust ") +
          (trust > 0 ? "+" : "") +
          trust,
  };
}
const priority = (e) =>
  ({
    War: 12,
    "Joint defense": 11,
    "Proxy support": 10,
    "Cold war": 9,
    Sanctions: 9,
    Protectorate: 8,
    "Secret pact": 8,
    Alliance: 8,
    Puppet: 7,
    Vassal: 7,
    "Trade bloc": 6,
    "Non-aggression": 5,
    Truce: 4,
    Rivalry: 3,
  })[e.kind] ?? (e.group ? 2 : 1);

export function relations(report, focus) {
  const nations = new Map(report.nations.map((n) => [n.id, n]));
  const links = new Map();
  function insert(e) {
    if (!nations.has(e.a) || !nations.has(e.b) || e.a === e.b) return;
    const key = pairKey(e);
    const existing = links.get(key);
    if (!existing || priority(e) > priority(existing)) {
      if (existing?.trust != null && e.kind !== "War")
        e = { ...e, trust: existing.trust };
      links.set(key, e);
    }
  }
  for (const e of report.ties) insert(e);
  // Only include group links to the selected member, avoiding a quadratic clique.
  for (const group of report.groups ?? [])
    if (group.members.includes(focus)) {
      for (const id of group.members)
        insert({ a: focus, b: id, kind: group.kind, group: group.name });
    }
  for (const w of report.wars ?? []) {
    insert({ a: w.a, b: w.b, kind: "War" });
    for (const [side, a] of [w.a, w.b].entries()) {
      for (const b of w.allies?.[side] ?? [])
        insert({ a, b, kind: "Joint defense" });
      for (const b of w.proxies?.[side] ?? [])
        insert({ a, b, kind: "Proxy support" });
    }
  }
  // A border explains a relationship, never replaces an alliance or a war.
  // Keep the nearest towns in the report's order, even for reversed treaties.
  for (const near of report.neighbors ?? []) {
    const key = pairKey(near);
    const current = links.get(key);
    if (current) links.set(key, { ...current, neighbor: near });
    else
      insert({
        a: near.a,
        b: near.b,
        kind: near.border ? "Border contact" : "Nearby contact",
        contactOnly: true,
        neighbor: near,
      });
  }
  const edges = [...links.values()].sort(
    (a, b) =>
      Number(includes(b, focus)) - Number(includes(a, focus)) ||
      priority(b) - priority(a) ||
      closer(a, b) ||
      Math.abs(b.trust || 0) - Math.abs(a.trust || 0) ||
      a.a - b.a ||
      a.b - b.b,
  );
  const direct = new Map(
    edges.filter((e) => includes(e, focus)).map((e) => [partner(e, focus), e]),
  );
  const neighbors = [...direct]
    .filter(([, e]) => e.neighbor)
    .sort(([, a], [, b]) => closer(a, b));
  return { nations, edges, direct, neighbors, focus };
}

// Direct contacts first, then their contacts, then the most populated nations.
// Disconnected nations have no line to the focus and never imply a treaty.
export function network(graph, limit) {
  const { nations, edges, direct, neighbors, focus } = graph;
  const ids = new Set();
  const add = (id) => {
    if (ids.size < limit && id !== focus) ids.add(id);
  };
  for (const id of direct.keys()) {
    // Let a small neighboring clan stay visible even in a crowded network.
    if (ids.size === limit - 1 && neighbors.length) add(neighbors[0][0]);
    add(id);
    if (ids.size >= limit) break;
  }
  for (const e of edges) {
    if (direct.has(e.a)) add(e.b);
    if (direct.has(e.b)) add(e.a);
  }
  if (ids.size < limit)
    for (const n of [...nations.values()].sort(
      (a, b) => b.pop - a.pop || a.id - b.id,
    ))
      add(n.id);
  const nodes = [focus, ...ids];
  const local = new Set(nodes);
  return {
    nodes,
    edges: edges
      .filter((e) => local.has(e.a) && local.has(e.b))
      .slice(0, limit * 3),
  };
}

export function layout(nodes, width, height) {
  const w = width / 2,
    h = height / 2,
    rx = w * 0.8,
    ry = h * 0.74;
  const step = (2 * Math.PI) / Math.max(1, nodes.length - 1);
  return new Map(
    nodes.map((id, i) => {
      const angle = (i - 1) * step - Math.PI / 2;
      return [
        id,
        i === 0 ? [w, h] : [w + rx * Math.cos(angle), h + ry * Math.sin(angle)],
      ];
    }),
  );
}

function circle(ctx, x, y, r, color, filled = false) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  if (filled) {
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.strokeStyle = color;
    ctx.stroke();
  }
}

function style(ctx, e, bold) {
  const [color, , dash] = ink[category(e)];
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = bold ? 2.3 : 1.4;
}

function diagram(ctx, w, h, graph, shown, positions, hover) {
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  const cx = w / 2,
    cy = h / 2;
  const haze = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(cx, cy));
  haze.addColorStop(0, "#19525b5e");
  haze.addColorStop(1, "#102e5300");
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#75abce38";
  for (const scale of [0.51, 1, 1.025]) {
    ctx.setLineDash(scale === 1 ? [] : [2, 6]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, cx * 0.8 * scale, cy * 0.74 * scale, 0, 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  const r = Math.min(86, Math.min(w, h) * 0.163);
  circle(ctx, cx, cy, r, "#72cfc147");
  for (let i = 0; i < 60; i++) {
    const angle = (i * Math.PI) / 30;
    const x = Math.cos(angle),
      y = Math.sin(angle),
      d = i % 5 === 0 ? 8 : 3;
    ctx.beginPath();
    ctx.moveTo(cx + x * (r + 3), cy + y * (r + 3));
    ctx.lineTo(cx + x * (r + 3 + d), cy + y * (r + 3 + d));
    ctx.stroke();
  }
  // Subordinate paths curve around the central badge.
  for (const e of shown.edges.slice().reverse()) {
    const [x, y] = positions.get(e.a),
      [u, v] = positions.get(e.b);
    const direct = includes(e, graph.focus);
    const bright =
      hover == null || hover === graph.focus ? direct : includes(e, hover);
    ctx.globalAlpha = bright ? 0.94 : direct ? 0.36 : 0.46;
    style(ctx, e, bright);
    const dx = u - x,
      dy = v - y;
    const bend = direct ? 0.09 : 0.34;
    const controlX = (x + u) / 2 - dy * bend,
      controlY = (y + v) / 2 + dx * bend;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(controlX, controlY, u, v);
    ctx.stroke();
    if (bright) {
      const xmid = (x + u + controlX * 2) / 4,
        ymid = (y + v + controlY * 2) / 4;
      circle(ctx, xmid, ymid, 5, "#08182b", true);
      circle(ctx, xmid, ymid, 3, ink[category(e)][0], true);
    }
  }
  ctx.restore();
}

// Precompute gently elevated spherical arcs only on a new selection or snapshot.
export function capitalArcs(graph, cities, point) {
  const arcs = [],
    capitals = new Map();
  function coord(id) {
    if (!capitals.has(id)) {
      const c = cities[graph.nations.get(id)?.capital];
      if (c) capitals.set(id, point(c.tile));
    }
    return capitals.get(id);
  }
  coord(graph.focus);
  for (const e of graph.edges) {
    if (arcs.length >= 110) break;
    const bold = includes(e, graph.focus);
    if (!bold && ["neutral", "neighbor"].includes(category(e))) continue;
    const a = coord(e.a),
      b = coord(e.b);
    if (!a || !b) continue;
    const span = Math.acos(Math.max(-1, Math.min(1, a.dot(b))));
    if (span < 1e-7) continue;
    const tangent = b.clone().addScaledVector(a, -a.dot(b));
    if (tangent.lengthSq() < 1e-9)
      tangent
        .set(Math.abs(a.x) < 0.9 ? 1 : 0, Math.abs(a.x) < 0.9 ? 0 : 1, 0)
        .cross(a);
    tangent.normalize();
    const count = Math.max(10, Math.ceil(span * 28));
    const path = Array.from({ length: count + 1 }, (_, i) => {
      const t = i / count;
      const altitude = 1 + Math.min(0.07, span * 0.14) * Math.sin(Math.PI * t);
      return a
        .clone()
        .multiplyScalar(Math.cos(span * t))
        .addScaledVector(tangent, Math.sin(span * t))
        .multiplyScalar(altitude);
    });
    arcs.push({ e, bold, path });
  }
  return { arcs: arcs.reverse(), capitals };
}
function globe(ctx, w, h, graph, paths, camera, normal, distance) {
  ctx.clearRect(0, 0, w, h);
  if (distance < 0.007 || !paths.capitals.size) return;
  ctx.save();
  const v = normal.clone();
  const threshold = 1 / (1 + distance);
  const project = (p) => {
    if (p.dot(normal) < threshold) return false;
    v.copy(p).project(camera);
    if (v.z > 1 || v.z < -1) return false;
    v.x = (v.x + 1) * w * 0.5;
    v.y = (1 - v.y) * h * 0.5;
    return true;
  };
  for (const { e, bold, path } of paths.arcs) {
    ctx.beginPath();
    let drawing = false,
      visible = false;
    for (const p of path) {
      if (!project(p)) {
        drawing = false;
        continue;
      }
      if (drawing) {
        ctx.lineTo(v.x, v.y);
        visible = true;
      } else ctx.moveTo(v.x, v.y);
      drawing = true;
    }
    if (!visible) continue;
    ctx.globalAlpha = bold ? 1 : 0.59;
    ctx.lineWidth = bold ? 5 : 3;
    ctx.strokeStyle = "#051222b0";
    ctx.setLineDash([]);
    ctx.stroke();
    style(ctx, e, bold);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  for (const [id, p] of paths.capitals) {
    const focus = id === graph.focus;
    if (!project(p) || (!focus && !graph.direct.has(id))) continue;
    const color = focus ? "#ffdc91" : ink[category(graph.direct.get(id))][0];
    circle(ctx, v.x, v.y, focus ? 10 : 7, "#03111cce", true);
    circle(ctx, v.x, v.y, focus ? 9 : 6, color);
    circle(ctx, v.x, v.y, 3, color, true);
  }
  ctx.restore();
}

export function dipMap({ pick }) {
  const el = document.createElement("section");
  el.id = "dip-chart";
  const canvas = document.createElement("canvas");
  const legend = document.createElement("div"),
    title = document.createElement("div"),
    buttons = document.createElement("div");
  legend.className = "dip-key";
  title.className = "dip-chart-title";
  buttons.className = "dip-nodes";
  el.append(canvas, title, buttons, legend);
  document.getElementById("tactics").after(el);
  const ctx = canvas.getContext("2d");
  let selected,
    route,
    mode,
    report,
    graph,
    paths,
    shown,
    positions,
    hover,
    dirty = true,
    w,
    h,
    pixel;
  el.hidden = true;
  function close() {
    if (el.hidden) return;
    el.hidden = true;
    document.body.classList.remove("dip-chart-on", "dip-web-on", "dip-tracing");
    route = null;
    buttons.replaceChildren();
    report = graph = paths = positions = shown = hover = null;
    canvas.width = canvas.height = 1;
    w = h = 0;
  }
  function set(id, type, trace = null) {
    if (selected !== id || type !== mode || route !== trace || el.hidden) {
      report = hover = null;
    }
    selected = id;
    mode = type;
    route = trace;
    document.body.classList.toggle("dip-tracing", !!route);
    document.body.classList.add("dip-chart-on");
    document.body.classList.toggle("dip-web-on", mode === "network");
    el.hidden = false;
  }
  function focus(id, description) {
    hover = id;
    dirty = true;
    if (description) legend.textContent = description;
    else if (shown) legendFor(shown.edges);
  }
  function legendFor(edges) {
    const active = new Set(edges.map(category));
    legend.replaceChildren();
    if (!active.size) legend.textContent = "No diplomatic ties recorded here";
    for (const k of active) {
      const [color, caption, dash] = ink[k];
      const tag = document.createElement("span");
      tag.style.setProperty("--line", color);
      tag.style.setProperty("--pattern", dash.length ? "dashed" : "solid");
      tag.textContent = caption;
      legend.append(tag);
    }
  }
  function buildNetwork(cities) {
    const world = { cities, diplomacy: report };
    const small = w < 520 || h < 340;
    const limit = small
      ? h < 260
        ? 4
        : 6
      : Math.min(12, 2 * Math.floor(Math.min(w / 136, h / 94)));
    shown = network(graph, Math.max(limit, 4));
    positions = layout(shown.nodes, w, h);
    buttons.replaceChildren();
    const visibleCount = shown.nodes.length;
    title.textContent = `Relations · ${visibleCount} of ${graph.nations.size} nations`;
    for (const id of shown.nodes) {
      const [x, y] = positions.get(id),
        n = graph.nations.get(id),
        edge = graph.direct.get(id),
        chosen = graph.focus === id;
      const node = document.createElement("button");
      const color = chosen
        ? "#ffd995"
        : edge
          ? ink[category(edge)][0]
          : "#879eb8";
      node.style.left = x + "px";
      node.style.top = y + "px";
      node.style.setProperty("--tint", color);
      node.style.setProperty(
        "--nation",
        `hsl(${((id * 0.618034) % 1) * 360} 57% 39%)`,
      );
      node.dataset.nation = id;
      node.setAttribute("aria-pressed", String(chosen));
      const seal = document.createElement("i"),
        name = document.createElement("span"),
        info = document.createElement("em");
      const country = countryName(world, id);
      const capital = cities[capitalIndex(world, id)]?.name;
      seal.textContent = country.charAt(0);
      seal.setAttribute("aria-hidden", "true");
      name.textContent = country;
      const near = proximity(edge, cities, graph.focus);
      const detail = chosen
        ? `${graph.direct.size} connection${graph.direct.size === 1 ? "" : "s"}`
        : (edge?.group ?? edge?.kind ?? "No direct tie");
      info.textContent = detail;
      const travel = journeyInfo(edge?.neighbor?.journey, "contact");
      const description = near
        ? [
            near.reason,
            travel?.distance ?? near.distance,
            near.towns,
            travel?.terrain,
            travel?.effect,
            near.trust,
          ]
            .filter(Boolean)
            .join(" · ")
        : "";
      node.title = [
        country,
        capital && "Capital " + capital,
        detail,
        description ||
          (edge?.trust != null ? "Trust " + Math.round(edge.trust) : ""),
        travel && near.distance,
        travel?.cost,
        Number(n.pop).toLocaleString("en-US") + " people",
      ]
        .filter(Boolean)
        .join(" · ");
      node.setAttribute("aria-label", node.title);
      node.append(seal, name, info);
      if (near) {
        const range = document.createElement("em");
        range.className = "dip-distance";
        range.textContent =
          (edge.neighbor.border ? "Border " : "Near ") +
          (edge.neighbor.journey?.km ?? edge.neighbor.km) +
          " km";
        if (edge.contactOnly) info.remove();
        node.append(range);
      }
      node.onclick = () => pick(id);
      const preview =
        small && travel
          ? [near.towns, travel.distance, travel.terrain, travel.effect]
              .filter(Boolean)
              .join(" · ")
          : description;
      node.onpointerenter = node.onfocus = () => focus(id, preview);
      node.onpointerleave = node.onblur = () => focus(null);
      buttons.append(node);
    }
    legendFor(shown.edges);
  }
  function draw(state, point, camera, normal, distance) {
    if (el.hidden) return;
    const data = state.diplomacy;
    if (!data?.nations?.length) {
      close();
      return;
    }
    const resized =
      w !== canvas.clientWidth ||
      h !== canvas.clientHeight ||
      pixel !== devicePixelRatio;
    if (resized) {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      pixel = devicePixelRatio;
      const ratio = Math.min(2, pixel);
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    if (resized || data !== report) {
      report = data;
      graph = relations(
        report,
        report.nations.some((n) => n.id === selected)
          ? selected
          : report.nations[0].id,
      );
      dirty = true;
      if (route) {
        buttons.replaceChildren();
        legend.textContent = route.crossings.length
          ? "◆  Border crossing" +
            (route.crossings.length > 1 ? "s" : "") +
            "   ·   " +
            route.terrain
          : route.terrain + " route";
      } else if (mode === "network") buildNetwork(state.cities);
      else {
        buttons.replaceChildren();
        paths = capitalArcs(graph, state.cities, point);
        legendFor(paths.arcs.map((a) => a.e));
      }
    }
    if (route)
      return drawTrace(
        ctx,
        w,
        h,
        route,
        point,
        camera,
        normal,
        distance,
        radius,
      );
    if (mode === "network") {
      if (dirty) diagram(ctx, w, h, graph, shown, positions, hover);
      dirty = false;
    } else globe(ctx, w, h, graph, paths, camera, normal, distance);
  }
  return { set, draw, close };
}
