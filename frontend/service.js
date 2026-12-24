// Keep detailed rolls out of the globe snapshot. Cache only the last few
// requests in this viewer, including across quarter changes.
export function inspectRolls(get, refresh) {
  const cache = new Map();
  return (raw, side, unit) => {
    if (!raw.line?.register) return null;
    const path =
      `muster?start=${raw.started}&a=${raw.sides[0]}&b=${raw.sides[1]}&year=${raw.year}&side=${side}` +
      (unit != null ? "&unit=" + unit : "");
    if (!cache.has(path)) {
      cache.set(path, null);
      const finish = (data) => {
        if (!cache.has(path)) return;
        cache.set(path, data);
        refresh();
      };
      get(path).then(finish, () => finish({ rows: [], unavailable: true }));
      if (cache.size > 12) cache.delete(cache.keys().next().value);
    }
    return cache.get(path);
  };
}
export function fromRoll(data, q) {
  return (data?.rows ?? []).map(([id, wing, k, n, lost, role, experience]) => ({
    id,
    wing,
    k,
    n,
    alive: n - lost.slice(0, q + 1).reduce((a, b) => a + b, 0),
    role: data.roles[role],
    experience,
  }));
}
const sum = (a, i = 0, n = a.length) =>
  a.slice(i, i + n).reduce((x, y) => x + y, 0);
export function breakdown(strengths, c, p) {
  return [
    Array.from({ length: 5 }, (_, i) => sum(strengths, i * 12, 12)),
    Array.from({ length: 4 }, (_, i) => sum(strengths, c * 12 + i * 3, 3)),
    strengths.slice(c * 12 + p * 3, c * 12 + p * 3 + 3),
  ];
}
export function serviceCard(data, v, b, select) {
  if (!data) return "<small>Opening service register…</small>";
  const r = data.rows[0];
  if (!r) return "<small>No service record for this unit.</small>";
  const parts = ["Company", "Platoon", "Section"];
  const counts = r.strengths[v.q + 1];
  v.part0 ??= 0;
  v.part1 ??= 0;
  v.part2 ??= 0;
  const id = v.part0 * 12 + v.part1 * 3 + v.part2;
  const rows = breakdown(counts, v.part0, v.part1);
  const slots = rows
    .map((a, k) =>
      select(
        "part" + k,
        parts[k],
        a.map((n, i) => [i, i + 1 + " · " + n]),
        v["part" + k],
      ),
    )
    .join("");
  const start = r.strengths[0][id],
    left = counts[id];
  const title = `B${b.id + 1} · ${r.role} · ${r.experience} prior years in action`;
  const dots = Array.from(
    { length: 10 },
    (_, i) =>
      `<i class="${i < left ? "standing" : i < start ? "fallen" : "vacant"}"></i>`,
  ).join("");
  const log = data.rows
    .map((x, i) => {
      const a = x.strengths[0],
        z = x.strengths[i === 0 ? v.q + 1 : 4];
      return `<div class="ledger-year"><b>${x.year} · ${x.edge.join("–")}</b><br>Section ${a[id]} → ${z[id]} · Battalion ${sum(a)} → ${sum(z)}
   <br>${x.raised === x.year ? "First recorded" : `${x.arrived} joined · ${x.released} transferred out`}</div>`;
    })
    .join("");
  return `<div class="ranks">${slots}</div><article class="unit-card"><b>${title}</b>
 <div class="unit-slots" aria-label="${left} standing, ${start - left} lost">${dots}</div>
 <span>${left} standing · ${start - left} lost this year · ${10 - start} unfilled</span>
 <details ${v.journal ? "open" : ""} data-report="journal"><summary>Section history · ${data.rows.length} years</summary>${log}</details></article>`;
}
export function commandReport(w, v, state) {
  const l = w.line.lines[v.sector],
    k = v.side,
    m = l.brief?.[k];
  if (!m) return "";
  const town = (i) => state.cities[i]?.name ?? "Town " + i;
  const percent = (a) => Math.round(a * 100) + "%";
  const reports = (w.line.trains ?? []).filter((c) => c.side === k);
  const travel = reports
    .map((c) => {
      const t =
        c.path[
          Math.round(
            (c.path.length - 1) *
              Math.min(1, (w.year - c.raised) / Math.max(1, c.due - c.raised)),
          )
        ];
      return `<div class="ledger-year"><strong>${town(c.from)} → ${town(c.to)}</strong><br>${c.status} · ${c.count} troops · ${c.ended ?? "due " + c.due}
 <br>${c.stores.toFixed(2)} steel · ${c.fuel.toFixed(2)} fuel · ${c.spares.toFixed(2)} tools
 <br>${c.path.length} regions${c.ended == null ? " · Near " + t : ""}</div>`;
    })
    .join("");
  return `<details class="unit-card" data-report="brief" ${v.brief ? "open" : ""}><summary>Commander’s view · ${l.tactic[k]}</summary>
 <p>${w.theater.commands[k].general} · ${m.reason}.</p>
 <p>${m.last_seen ? `Enemy estimate ${m.estimate.toLocaleString()} in ${m.last_seen} · ${percent(m.confidence)} confidence` : "No current estimate"}<br>Actual at deployment ${m.actual.toLocaleString()}<br>${m.scouts.toLocaleString()} scouts assigned</p>
 <p>Combat factors<br>Equipment ×${m.equipment.toFixed(2)} · Experience and roles ×${m.combat.toFixed(2)} · Weather ×${m.weather.toFixed(2)}</p></details>
 <details class="unit-card" data-report="deliveries" ${v.deliveries ? "open" : ""}><summary>Supply and replacements · ${reports.length}</summary>
 <p>Food delivered to the army this year · ${(w.operations?.delivery?.[k] ?? 0).toFixed(2)}</p>
 ${travel || "<p>No recent replacement columns.</p>"}</details>`;
}
