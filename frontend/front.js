// A chart stores one allocation per wing plus exceptions for direct orders.
// Derive the same battalions as the server and apportion recorded survivors
// with cumulative rounding so that drill-down never invents personnel.
import { serviceCard, commandReport } from "./service.js";
const pct = (n) => Math.round(n * 100) + "%";
const labels = ["Left", "Center", "Right"];
const edgeOf = (l) => l.edge ?? l[0];
export const detailed = (w) => !!w?.line?.lines?.[0]?.steps?.length;
export function roster(chart, side, q = 3) {
  const { lines, strength, goals, assignments } = chart;
  const rows = [],
    seen = new Map(),
    pairs = new Map(lines.map((l, i) => [edgeOf(l).join(), i]));
  if (!lines.length) return rows;
  strength[side].forEach((total, wing) => {
    for (let b = 0; b * 600 < total; b++) {
      const id = b * 3 + wing;
      const k =
        pairs.get(assignments[side][id]?.join()) ??
        (goals[side] && b % 3 === 0 ? goals[side] - 1 : id % lines.length);
      const line = lines[k],
        key = k * 3 + wing,
        before = seen.get(key) ?? 0,
        n = Math.min(600, total - b * 600);
      const fraction =
        (line.steps?.[q]?.wings[side][wing] ?? 1) /
        (line.deployed?.[side][wing] || 1);
      const alive =
        Math.round((before + n) * fraction) - Math.round(before * fraction);
      seen.set(key, before + n);
      rows.push({ id, wing, k, n, alive });
    }
  });
  return rows.sort((a, b) => a.id - b.id);
}
export function subdivision(n, size) {
  return Array.from({ length: Math.ceil(n / size) }, (_, i) =>
    Math.min(size, n - size * i),
  );
}
export function sectorFrame(w, k, q) {
  if (!detailed(w)) return w;
  const l = w.line.lines[k],
    step = l.steps[q],
    forces = step.wings;
  const name =
    { Open: "Open land", River: "River crossing", Woods: "Woodland" }[
      l.ground
    ] ?? l.ground;
  return {
    ...w,
    forces,
    fronts: Array(3).fill(step.position),
    supply: l.supply,
    blocked: w.blocked || !l.active,
    theater: {
      ...w.theater,
      terrain:
        l.ground === "Approach" ? w.theater.terrain : Array(3).fill(name),
      commands: w.theater.commands.map((c, i) => ({
        ...c,
        casualties: l.deployed[i].map((v, j) => v - forces[i][j]),
      })),
    },
  };
}
export function frontBrief(w) {
  const c = w.line;
  if (!c) return "";
  return `<p>${c.shared ? c.lines.length + " border sectors" : "Expedition"} · ${c.lines.filter((l) => l.active ?? l[2]).length} active<br>${c.weapons.join(" vs ")}</p>`;
}
export function remembrance(state) {
  const rows = (state.front?.memory ?? [])
    .slice()
    .sort((a, b) => b[1].end - a[1].end)
    .slice(0, 6);
  return rows.length
    ? "<h3>After the fighting</h3>" +
        rows
          .map(
            ([, m]) =>
              `<p><small>Year ${m.end} · ${m.names.join(" and ")}</small><br>${m.terms} · ${m.losses.toLocaleString()} dead<br>Lingering distrust ${pct(m.resentment * Math.max(0, 1 - (state.year - m.end) / 120))}</p>`,
          )
          .join("")
    : "";
}
export function commandDesk(el, raw, v, cities, s, editable, change, order) {
  const chart = raw.line,
    side = v.side;
  const select = (name, title, items, value) =>
    `<label>${title}<select data-choice="${name}">${items.map(([id, text]) => `<option value="${id}" ${id === value ? "selected" : ""}>${text}</option>`).join("")}</select></label>`;
  let html = `<div class="grid">${select(
    "rate",
    "Replay speed",
    [0.25, 0.5, 1, 2, 4].map((n) => [n, n + "×"]),
    v.rate,
  )}<button data-choice="live" type="button">${v.canLive ? "Return to live" : "Latest record"}</button></div>`;
  if (detailed(raw)) {
    const lines = chart.lines,
      l = lines[v.sector],
      step = l.steps[v.q],
      gear = chart.gear[side];
    const options = lines.map((l, j) => [
      j,
      `${j + 1} · ${l.ground} · ${l.active ? "engaged" : "quiet"} · ${l.edge.join("–")}`,
    ]);
    const list = v.units;
    const battalion =
      list.find((b) => b.id === v.unit) ??
      list.find((b) => b.k === v.sector && b.alive) ??
      list.find((b) => b.alive) ??
      list[0];
    if (!v.pending) v.unit = battalion?.id ?? -1;
    html +=
      select(
        "sector",
        chart.shared ? "Border sector" : "Approach",
        options,
        v.sector,
      ) +
      `<div class="grid">${[0, 1, 2, 3].map((i) => `<button data-q="${i}" class="${i === v.q ? "active" : ""}">Q${i + 1}</button>`).join("")}</div>
 <div class="advance"><i style="width:${pct(step.position)}"></i></div>
 <div class="grid">${cities.map((c, i) => `<button data-army="${i}" class="${i === side ? "active" : ""}">${c.name}<br>${step.remaining[i].toLocaleString()} · −${step.loss[i]}<br>${l.tactic[i]}</button>`).join("")}</div>
 <p>${chart.weapons[side]} · ${pct(gear.issue)} issued${gear.issue < 1 ? " · remainder " + (s.front?.kits?.[gear.old] ?? "older kit") : ""}<br>Training ${pct(gear.training)} · Readiness ${pct(gear.ready)}<br>Supply ${pct(l.supply[side])} via ${s.cities[l.via[side]]?.name ?? cities[side].name} · Ammo ${pct(gear.ammunition)}</p>`;
    if (v.pending) html += "<small>Reading battalion register…</small>";
    if (chart.register && !v.pending && !list.length)
      html += "<small>No active units recorded.</small>";
    if (battalion) {
      html += select(
        "unit",
        "Follow battalion",
        list.map((b) => [
          b.id,
          `B${b.id + 1} · ${labels[b.wing]} · Sector ${b.k + 1} · ${b.alive}/${b.n}`,
        ]),
        v.unit,
      );
      if (chart.register) {
        html += serviceCard(
          v.inspect(raw, side, battalion.id),
          v,
          battalion,
          select,
        );
      } else {
        let count = battalion.alive;
        html += '<div class="ranks">';
        for (const [j, name] of ["Company", "Platoon", "Section"].entries()) {
          const parts = subdivision(count, [120, 30, 10][j]);
          if (!parts.length) break;
          const key = "part" + j;
          v[key] = Math.min(v[key] ?? 0, parts.length - 1);
          html += select(
            key,
            name,
            parts.map((n, id) => [id, id + 1 + " · " + n]),
            v[key],
          );
          count = parts[v[key]];
        }
        html +=
          "</div><small>Subunits divide the recorded wing strength. Figures on the field represent groups.</small>";
      }
    }
    html += commandReport(raw, v, s);
    if (editable) {
      const posted = chart.pending[side][v.unit],
        target = posted
          ? lines.findIndex((l) => l.edge.join() === posted.join()) + 1
          : 0;
      html +=
        select("dest", "Orders for next year", options, v.dest) +
        `<small>Main effort ${chart.orders[side] || "auto"} · Posting ${target || "auto"}</small><div class="grid"><button data-line="Goal">Set objective</button>${battalion?.alive ? `<button data-line="Post">Send B${v.unit + 1}</button>` : ""}<button data-line="Auto">Restore command</button></div>`;
    } else
      html += "<p>Playback only. Orders are available at the live front.</p>";
  } else
    html +=
      "<small>Annual report only. No quarterly record for this year.</small>";
  el.innerHTML = html;
  for (const d of el.querySelectorAll("details[data-report]")) {
    d.ontoggle = () => {
      if (d.isConnected) v[d.dataset.report] = d.open;
    };
  }
  el.onchange = (e) => change(e.target.dataset.choice, +e.target.value);
  el.onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const { choice, q, army, line } = b.dataset;
    if (choice === "live") change("live");
    if (q != null) change("q", +q);
    if (army != null) change("side", +army);
    if (line && editable)
      order(
        raw,
        side,
        line,
        line === "Auto" ? 0 : v.dest + 1,
        Math.max(v.unit, 0),
      );
  };
}

// Each border segment is perpendicular to its two neighboring tile centers.
// Political control changes at occupation. The smaller line moves every battle.
export function battleEdges(ctx, w, state, project, focus, zoom) {
  const chart = w.line;
  if (!chart?.shared) return false;
  const xy = (id) => {
    const p = project(id);
    return p && !Array.isArray(p) ? [p.x, p.y] : p;
  };
  ctx.save();
  ctx.lineCap = "round";
  function mark(edge, p, color, thick, old, index) {
    const a = xy(edge[0]),
      b = xy(edge[1]);
    if (!a || !b) return;
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      x = a[0] + dx * p,
      y = a[1] + dy * p;
    ctx.beginPath();
    const adj = (old ? chart.original : chart.neighbors)?.[index] ?? [];
    // Split each triangle at the midpoint between its two crossings.
    const ends = [];
    for (const j of adj) {
      const other = old ? chart.prior[j] : edgeOf(chart.lines[j]);
      const t = old ? 0.5 : (chart.lines[j].position ?? chart.lines[j][1]);
      const u = xy(other[0]),
        v = xy(other[1]);
      if (u && v)
        ends.push([
          (x + u[0] * (1 - t) + v[0] * t) * 0.5,
          (y + u[1] * (1 - t) + v[1] * t) * 0.5,
        ]);
    }
    if (ends.length === 0) ends.push([x - 0.29 * dy, y + 0.29 * dx]);
    if (ends.length === 1) ends.push([x * 2 - ends[0][0], y * 2 - ends[0][1]]);
    ctx.moveTo(...ends[0]);
    ctx.quadraticCurveTo(x, y, ...ends[1]);
    if (!old) {
      ctx.strokeStyle = "#161928bb";
      ctx.lineWidth = thick + 2.6;
      ctx.stroke();
    }
    ctx.lineWidth = thick;
    ctx.strokeStyle = color;
    ctx.stroke();
    if (
      !old &&
      focus &&
      (chart.lines[index].active ?? chart.lines[index][2]) &&
      Math.hypot(dx, dy) > 40
    ) {
      [0, 1].forEach((i) => {
        const q = i ? b : a;
        const u = x * 0.68 + q[0] * 0.32,
          v = y * 0.68 + q[1] * 0.32;
        ctx.strokeStyle = i ? "#ff8869" : "#82daff";
        ctx.beginPath();
        ctx.moveTo(...q);
        ctx.lineTo(u, v);
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#101827";
        ctx.fillRect(u - 6, v - 4, 12, 8);
        ctx.strokeRect(u - 6, v - 4, 12, 8);
        ctx.beginPath();
        ctx.moveTo(u - 5, v - 3);
        ctx.lineTo(u + 5, v + 3);
        ctx.moveTo(u + 5, v - 3);
        ctx.lineTo(u - 5, v + 3);
        ctx.stroke();
      });
    }
  }
  if (focus) {
    ctx.setLineDash([3, 4]);
    chart.prior.forEach((e, j) => mark(e, 0.5, "#fff5d4b0", 2, true, j));
    ctx.setLineDash([]);
  }
  for (const [index, l] of chart.lines.entries()) {
    const active = l.active ?? l[2];
    mark(
      edgeOf(l),
      l.position ?? l[1],
      active ? "#ffcf63" : "#e0d5ae",
      active ? (focus ? 3.6 : 2.7) : 1.4,
      false,
      index,
    );
  }
  for (const [id, h] of Object.entries(state.front?.held ?? {})) {
    if (h.sides[0] !== w.sides[0] || h.started !== w.started) continue;
    const a = xy(Number(id));
    if (!a) continue;
    const size = Math.min(17, Math.max(4, 2.5 / zoom));
    ctx.save();
    ctx.beginPath();
    ctx.arc(...a, size, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = h.home === w.sides[0] ? "#65d3fe" : "#ff927d";
    ctx.lineWidth = 2;
    for (let k = -size * 2; k < size * 2; k += 5) {
      ctx.beginPath();
      ctx.moveTo(a[0] + k - size, a[1] - size);
      ctx.lineTo(a[0] + k + size, a[1] + size);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
  return true;
}

export function homeFront(state, i) {
  const town = state.front?.towns?.[i];
  if (!town) return "";
  const active = state.wars.find((w) => w.sides.includes(i));
  const records = (state.land?.past ?? [])
    .filter(
      (e) =>
        e.town === i &&
        [
          "Occupation",
          "Raid",
          "Negotiation",
          "Command",
          "Independence",
        ].includes(e.subject),
    )
    .slice(-3)
    .reverse();
  return `<article class="border-story"><small>Home front · ${state.cities[i].name}</small><h3>${pct(town.labor)} of production labor available</h3>
 <p>${pct(town.damage)} damage · ${town.displaced.toLocaleString()} displaced over time · ${town.veterans.toLocaleString()} veteran returns</p>
 ${active ? `<button data-action="war${active.sides[0]}">Follow campaign · ${active.cause} ↗</button>` : ""}
 ${town.last ? `<p>${town.last}</p>` : ""}
 ${records.map((e) => `<button class="row" data-action="go${e.tile}"><small>Year ${e.year} · ${e.subject}</small>${e.text}</button>`).join("")}</article>`;
}
