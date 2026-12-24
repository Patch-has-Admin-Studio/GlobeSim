import * as T from "./vendor/three.module.js";
import { drawForces } from "./forces.js";

const sides = ["#6aceef", "#ed836d"];
const progressByPath = new WeakMap();

// A front's share is a fraction of distance on the globe. Screen distance
// changes as the globe turns, so it would shift troops from tile to tile.
function fractions(tiles, point) {
  if (tiles.length === 2) return [0, 1];
  if (progressByPath.has(tiles)) return progressByPath.get(tiles);
  const lengths = [0];
  let prev = point(tiles[0]),
    total = 0;
  for (let i = 1; i < tiles.length; i++) {
    const next = point(tiles[i]);
    total += prev.angleTo(next);
    lengths.push(total);
    prev = next;
  }
  const steps = lengths.map((d, i) =>
    total ? d / total : i / (tiles.length - 1),
  );
  progressByPath.set(tiles, steps);
  return steps;
}

function along(path, steps, progress) {
  const f = Math.max(0, Math.min(1, progress));
  let i = 1;
  while (i < steps.length - 1 && steps[i] < f) i++;
  const t = (f - steps[i - 1]) / (steps[i] - steps[i - 1] || 1);
  const [x, y] = path[i - 1],
    [X, Y] = path[i];
  return [x + (X - x) * t, y + (Y - y) * t, i];
}

function stroke(ctx, path, color, width, dash = []) {
  ctx.beginPath();
  let previous;
  for (const p of path) {
    if (p && previous) ctx.lineTo(p[0], p[1]);
    else if (p) ctx.moveTo(p[0], p[1]);
    previous = p;
  }
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.setLineDash([]);
}

function standoff(ctx, war, bases, selected) {
  const [a, b] = bases;
  const crowded =
    a && b && Math.abs(a[0] - b[0]) < 90 && Math.abs(a[1] - b[1]) < 90;
  for (const [k, pos] of bases.entries()) {
    if (!pos) continue;
    const [x, y] = pos;
    ctx.fillStyle = "#081827";
    ctx.strokeStyle = sides[k];
    ctx.lineWidth = 2;
    ctx.fillRect(x - 9, y - 9, 18, 18);
    ctx.strokeRect(x - 9, y - 9, 18, 18);
    ctx.fillStyle = sides[k];
    ctx.fillRect(x - 5, y - 5, 3, 10);
    ctx.fillRect(x + 2, y - 5, 3, 10);
    if (!selected) continue;
    const top = crowded && k === (a[1] < b[1] ? 0 : 1) ? y - 76 : y + 12;
    ctx.fillStyle = "#081827ef";
    ctx.fillRect(x - 43, top, 86, 64);
    ctx.textAlign = "center";
    ctx.font = "bold 11px Segoe UI";
    ctx.fillStyle = sides[k];
    ctx.fillText("Holding", x, top + 14);
    for (const [j, lane] of ["Left", "Center", "Right"].entries())
      ctx.fillText(
        lane + " " + war.forces[k][j].toLocaleString(),
        x,
        top + 29 + j * 14,
        80,
      );
  }
}

// The server orders route tiles from a to b. Older recordings contain endpoints only.
export function tradeTrail(ctx, route, cities, project, selected, progress) {
  const a = cities[route.a].tile,
    b = cities[route.b].tile;
  const tiles = route.journey?.path?.length >= 2 ? route.journey.path : [a, b];
  const active = selected === a || selected === b;
  const sea = route.journey?.sea ?? route.sea;
  const color = sea
    ? active
      ? "#9de9ff"
      : "#75d5ff"
    : active
      ? "#ffda8b"
      : "#fae5ad";
  const offset = (tiles.length - 1) * progress;
  let prev,
    cargo,
    visible = false;
  ctx.beginPath();
  for (let i = 0; i < tiles.length; i++) {
    const p = project(tiles[i]);
    if (p && prev) {
      visible = true;
      ctx.lineTo(p[0], p[1]);
      if (i - 1 <= offset && offset <= i) {
        const t = offset - i + 1;
        cargo = [
          prev[0] + (p[0] - prev[0]) * t,
          prev[1] + (p[1] - prev[1]) * t,
        ];
      }
    } else if (p) ctx.moveTo(p[0], p[1]);
    // Start a new stroke after any leg hidden behind the horizon.
    prev = p;
  }
  if (!visible) return;
  ctx.lineWidth = active ? 2 : 1;
  ctx.strokeStyle = color;
  ctx.setLineDash([4, 5]);
  ctx.stroke();
  ctx.setLineDash([]);
  if (cargo) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cargo[0], cargo[1], active ? 4 : 2, 0, 2 * Math.PI);
    ctx.fill();
  }
}

import { battleEdges } from "./front.js";
export function campaignMap(
  canvas,
  state,
  point,
  camera,
  normal,
  focus,
  frame,
  zoom,
  selected,
  time,
  theme,
  night,
  recorded,
  road,
) {
  const ctx = canvas.getContext("2d"),
    W = innerWidth,
    H = innerHeight;
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  ctx.clearRect(0, 0, W, H);
  if (zoom < 0.006) return;
  // Reuse projected tiles where several shipments follow the same road.
  const projected = new Map();
  const project = (tile) => {
    if (projected.has(tile)) return projected.get(tile);
    const v = point(tile);
    let pos = null;
    if (v.dot(normal) >= 1 / (1 + zoom)) {
      const p = v.multiplyScalar(1.003).project(camera);
      pos = [((1 + p.x) * W) / 2, ((1 - p.y) * H) / 2];
    }
    projected.set(tile, pos);
    return pos;
  };
  const proj = (i) => project(state.cities[i].tile);
  if (night || theme === "Space") {
    for (let i = 0; i < state.cities.length; i++) {
      const c = state.cities[i],
        pos = proj(i);
      if (!pos || !c.n) continue;
      if (night && c.era >= 9) {
        const [x, y] = pos,
          g = ctx.createRadialGradient(x, y, 1, x, y, 14);
        g.addColorStop(0, "#ffe7ac");
        g.addColorStop(1, "#ffb34900");
        ctx.fillStyle = g;
        ctx.fillRect(x - 14, y - 14, 28, 28);
      }
      if (theme === "Space" && c.orbit && i % 4 === 0) {
        const a = i * 4.32 + time * 0.00018;
        const p = new T.Vector3(
          Math.cos(a),
          Math.sin(a) * Math.cos(i),
          Math.sin(a) * Math.sin(i),
        ).multiplyScalar(1.085 + (i % 7) * 0.018);
        if (p.dot(normal) > 0.07 && zoom > 0.66) {
          p.project(camera);
          const x = ((p.x + 1) * W) / 2,
            y = ((1 - p.y) * H) / 2;
          ctx.fillStyle = c.colonies ? "#ffd896" : "#92e5fd";
          ctx.fillRect(x - 2, y - 2, 4, 4);
          ctx.fillRect(x - 7, y - 1, 14, 2);
        }
      }
    }
  }
  if (road) road.draw(ctx, time, theme, selected);
  if (!road)
    for (const r of state.routes) {
      if (
        !["Trade", "Alliance", "Free trade"].includes(r.status) ||
        zoom > 0.42
      )
        continue;
      const delta = state.speed ? (time * 0.00011) % 1 : 0.5;
      const t = !r.flows.some((v) => v !== 0)
        ? -1
        : r.flows.reduce((x, y) => x + y, 0) > 0
          ? delta
          : 1 - delta;
      tradeTrail(ctx, r, state.cities, project, selected, t);
    }
  if (road && ["Trade", "Transport"].includes(theme)) return;
  for (const current of state.wars) {
    const selectedWar = current.sides[0] === focus;
    const w = selectedWar && recorded ? recorded : current;
    if (w.blocked) {
      standoff(ctx, w, w.sides.map(proj), selectedWar);
      continue;
    }
    const tiles =
      w.journey?.path?.length >= 2
        ? w.journey.path
        : w.sides.map((id) => state.cities[id].tile);
    const path = tiles.map(project);
    stroke(ctx, road?.follow(tiles) ?? path, "#ff765a", 3, [7, 4]);
    if (w.operations && (selectedWar || zoom < 0.42)) {
      drawForces(ctx, { wars: [w], forces: w.operations }, project, null, road);
    }
    if (battleEdges(ctx, w, recorded ? {} : state, project, selectedWar, zoom))
      continue;
    if (!selectedWar || path.some((p) => !p)) continue;
    const length = path.reduce(
      (sum, [x, y], i) =>
        i ? sum + Math.hypot(x - path[i - 1][0], y - path[i - 1][1]) : sum,
      0,
    );
    if (length < 100) continue;
    const steps = fractions(tiles, point);
    const fronts =
      (!recorded && frame != null ? w.history?.[frame] : null) ??
      w.fronts ??
      w.history.at(-1);
    const positions = [];
    for (let j = 0; j < 3; j++) {
      const lane = (j - 1) * Math.min(85, length * 0.25);
      const f = fronts[j],
        [x, y, leg] = along(path, steps, f);
      // Average the heading on both sides of a bend before placing the flanks.
      const span = Math.min(0.25, 36 / length);
      const [ax, ay] = along(path, steps, f - span);
      const [bx, by] = along(path, steps, f + span);
      const angle = Math.atan2(by - ay, bx - ax);
      const dx = Math.cos(angle),
        dy = Math.sin(angle);
      const u = x - dy * lane,
        v = y + dx * lane;
      positions.push([u, v]);
      for (let k = 0; k < 2; k++) {
        const col = sides[k],
          sign = k ? 1 : -1;
        const px = u + sign * dx * 46,
          py = v + sign * dy * 46;
        const supply = k ? path.slice(leg).reverse() : path.slice(0, leg);
        // Keep the route up to the final approach to each formation.
        while (supply.length > 1) {
          const [sx, sy] = supply.at(-1);
          if (Math.hypot(sx - x, sy - y) > 46) break;
          supply.pop();
        }
        supply.push([px, py]);
        stroke(ctx, supply, col, 2, [3, 4]);
        const strength = w.forces[k][j];
        // Until both formations arrive, their only counters are on the
        // actual route. The planned line of contact stays visible in gold.
        if (w.operations && !w.operations.contact[j]) continue;
        const number = strength
          ? Math.min(21, Math.ceil(Math.log10(strength + 1) * 4))
          : 0;
        if (w.reinforcements[k] && strength) {
          const distance = ((time * 0.0003 + j / 3) % 1) * (supply.length - 1);
          const i = Math.floor(distance),
            t = distance - i;
          const [sx, sy] = supply[i],
            [ex, ey] = supply[i + 1];
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(sx + (ex - sx) * t, sy + (ey - sy) * t, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.save();
        ctx.translate(u, v);
        ctx.rotate(angle);
        for (let m = 0; m < number; m++) {
          const colX =
              sign *
              (9 + Math.floor(m / 7) * 5 + 1.2 * Math.cos(time * 0.002 + m)),
            rowY = ((m % 7) - 3) * 5;
          ctx.fillStyle = col;
          ctx.strokeStyle = "#102633";
          ctx.lineWidth = 1;
          ctx.fillRect(colX - 2, rowY - 2, 4, 4);
          ctx.strokeRect(colX - 2, rowY - 2, 4, 4);
        }
        ctx.restore();
        ctx.fillStyle = "#081827";
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.fillRect(px - 22, py - 13, 44, 26);
        ctx.strokeRect(px - 22, py - 13, 44, 26);
        ctx.textAlign = "center";
        ctx.font = "bold 12px Segoe UI";
        ctx.fillStyle = col;
        ctx.fillText(w.forces[k][j].toLocaleString(), px, py + 4);
      }
    }
    stroke(ctx, positions, "#ffe2a2", 3);
  }
}
