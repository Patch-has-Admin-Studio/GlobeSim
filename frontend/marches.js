import { countryName } from "./country.js";
const types = ["Farm", "Mine", "Fort", "Timber camp"];
const colors = ["#c4d992", "#efb269", "#ff9180", "#68d4b4"];
export const condition = (d, y) =>
  d[7] > y
    ? "Closed"
    : d[8]
      ? "Isolated"
      : d[4] >= 50
        ? "Administered"
        : "Claimed";
export function district(s, v) {
  const d = s.land?.sites.find((x) => x[0] === v);
  if (!d) return "";
  const dispute = s.land.disputes[v],
    home = s.cities[d[1]],
    occupier = s.front?.held?.[v];
  return `<article class="border-story"><small>${condition(d, s.year)} · ${countryName(s, d[10])}</small><h3>${types[d[3]]} · Region ${v}</h3><p>Founded ${d[6]} · ${d[9]} workers from ${home.name} · ${d[4]}% control</p>
 <p>${d[8] ? `Isolated for ${d[8]} years. Reconnect before year 36 of isolation.` : `${d[5] ? "Road" : "Trail"} through region ${d[2]}. Roads strengthen supply and control.`}</p>
 ${occupier ? `<p>Held by ${s.cities[occupier.home].name} since year ${occupier.since}. Extraction and farm deliveries suspended.</p>` : ""}
 ${d[7] > s.year ? `<p>Production suspended until ${d[7]}.</p>` : ""}
 ${dispute ? `<p>${s.cities[dispute.buyer].name} seeks ${s.corridors.goods[dispute.ore]} access.</p>` : ""}
 <button data-action="realm-lands-${d[1]}">Frontier office · ${home.name} ↗</button></article>`;
}
export function lands(s, i) {
  if (!s.land) return "<p>Frontier surveys were not yet recorded.</p>";
  const a = s.cities[i].nation,
    m = s.land,
    [total, held, managed, conflicts] = m.totals,
    local = m.sites
      .filter((d) => d[10] === a)
      .sort((x, y) => (y[1] === i) - (x[1] === i) || y[6] - x[6]),
    plan = m.plans[a],
    fixed = local.filter((d) => condition(d, s.year) === "Administered").length;
  const pct = Math.round((100 * held) / Math.max(1, total));
  const recent = m.past
    .filter((e) => s.cities[e.town]?.nation === a)
    .reverse()
    .slice(0, 14);
  return `<div class="land-key">${types.map((x, k) => `<span style="color:${colors[k]}">● ${x}</span>`).join("")}</div>
 <article class="border-story"><small>National ambition</small>
 ${plan ? `<h3>${plan.aim}</h3><p>${plan.reason}.</p><p>${plan.status} · ${plan.since}</p><button data-action="go${plan.target}">Region ${plan.target} ↗</button>` : `<h3>Surveying nearby land</h3><p>The next survey is in ${6 - (s.year % 6)} years. Crews need food, at least 300 residents, wealth and a connected frontier.</p>`}</article>
 <h3>${countryName(s, a)} · ${local.length} rural districts</h3>
 <p>${fixed} administered · ${local.filter((d) => d[5]).length} roads · ${local.filter((d) => d[8]).length} isolated</p>
 <div class="grid"><button data-act="Sponsor">${m.sponsored.includes(i) ? "Funded" : "Sponsor survey · 1"}</button><button data-act="Mediate">Mediate claim</button></div>
 <p>Fund a stronger outpost from ${s.cities[i].name}, or negotiate the country's oldest open resource claim.</p>
 <details open><summary>Districts by origin</summary>${
   local
     .slice(0, 60)
     .map(
       (d) =>
         `<button class="row" data-action="go${d[0]}"><small>${s.cities[d[1]].name} · ${condition(d, s.year)} · ${d[4]}%</small><span style="color:${colors[d[3]]}">●</span> ${types[d[3]]} ${d[0]} ↗</button>`,
     )
     .join("") || "<p>No rural districts yet.</p>"
 }</details>
 <h3>World survey · ${pct}% claimed</h3><progress max="${total}" value="${held}"></progress><p>${held.toLocaleString()} of ${total.toLocaleString()} viable regions claimed · ${managed.toLocaleString()} administered · ${conflicts} open claims</p>
 <h3>Frontier reports</h3>${recent.map((e) => `<button class="row" data-action="go${e.tile}"><small>Year ${e.year} · ${e.subject}</small>${e.text}</button>`).join("") || "<p>No recent reports.</p>"}`;
}
export function landOverlay(ctx, s, i, project, time, road) {
  if (!s.land) return;
  const nation = s.cities[i]?.nation;
  ctx.save();
  for (const d of s.land.sites) {
    if (d[10] !== nation) continue;
    const a = project(d[0]),
      b = project(d[2]);
    if (!a) continue;
    const own = i === d[1],
      closed = d[8] || d[7] > s.year;
    ctx.globalAlpha = own ? 1 : 0.65;
    if (b && (!road || closed)) {
      ctx.strokeStyle = closed ? "#ff7056" : d[5] ? "#f7dfac" : "#eeddaa88";
      ctx.lineWidth = own ? 2 : 1;
      ctx.setLineDash(d[5] ? [] : [2, 4]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      if (own && !closed && d[5] && d[9]) {
        const t = (time / 5900 + d[0] * 0.242) % 1;
        ctx.fillStyle = "white";
        ctx.fillRect(
          a.x + (b.x - a.x) * t - 2,
          a.y + (b.y - a.y) * t - 2,
          4,
          4,
        );
      }
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = s.land.disputes[d[0]] ? "#ff6258" : "#051626";
    ctx.lineWidth = 2;
    ctx.fillStyle = closed ? "#8b8c89" : colors[d[3]];
    ctx.beginPath();
    ctx.arc(a.x, a.y, own ? 5 : 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
