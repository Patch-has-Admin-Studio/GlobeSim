import { decodeSpace } from "./future.js";
const pct = (n) => Math.round(n * 100) + "%";
const unit = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const sectors = ["Low orbit", "Moon", "Mars", "Asteroid belt"];
const mint = "#67e7c3",
  gold = "#f9c474",
  red = "#ff827b",
  ice = "#7ccffd",
  violet = "#c9a7ff";
const layers = {
  Allegiance: [
    [mint, "Independent"],
    [ice, "Loyal"],
    [gold, "Loyalty < 50%"],
    [red, "Rebellion"],
    [violet, "Federation"],
  ],
  Commerce: [
    [mint, "Trade"],
    [gold, "Piracy"],
    [red, "Blockade"],
    [ice, "Unpaired"],
  ],
  Conflict: [
    [ice, "Alliance"],
    [red, "At war"],
    [gold, "Rebellion"],
    [violet, "Blockade"],
  ],
};
export function colonies(s) {
  const byId = new Map((s.colonial?.posts || []).map((p) => [p.id, p]));
  return decodeSpace(s)
    .posts.filter((p) => p.n && byId.has(p.home * 4 + p.dest))
    .map((p) => {
      const political = byId.get(p.home * 4 + p.dest);
      const city = s.cities[p.home]?.name || "Unknown";
      return {
        ...p,
        ...political,
        stock: p.parts,
        rations: p.food,
        city,
        name: city + " · " + sectors[p.dest],
        blocked: political.blockade > s.year,
      };
    });
}
function color(p, layer) {
  if (layer === "Commerce")
    return p.blocked
      ? red
      : p.piracy > 0
        ? gold
        : p.partner != null
          ? mint
          : ice;
  if (layer === "Conflict")
    return p.enemy != null
      ? red
      : p.rebellion
        ? gold
        : p.blocked
          ? violet
          : p.ally != null
            ? ice
            : "#778ca0";
  return p.rebellion
    ? red
    : p.federation != null
      ? violet
      : p.independent
        ? mint
        : p.loyalty < 0.5
          ? gold
          : ice;
}
export function options(p, t) {
  const out = [];
  if (!p.independent) {
    out.push(
      [
        "Autonomy",
        "Reduce taxes for 60 years and build loyalty to the founding city.",
      ],
      ["Levy", "Collect more parts for 60 years at the cost of loyalty."],
    );
    if (!p.rebellion)
      out.push([
        "Rebellion",
        "Begin a five-year revolt against " + p.city + ". Residents may die.",
      ]);
    out.push([
      "Independence",
      "Release the settlement from its founding city immediately. Home deliveries and taxes will end.",
    ]);
  }
  if (p.enemy != null || p.blocked || p.rebellion)
    out.push([
      "Ceasefire",
      "End local fighting and blockades. A revolt ends in favor of the founder.",
    ]);
  if (!p.blocked) out.push(["Blockade", "Cut supply traffic for 12 years."]);
  if (p.stock >= 0.5 && p.defense < 1)
    out.push([
      "Defend",
      "Spend 0.5 parts to raise defense by up to 25 percentage points.",
    ]);
  if (!t || p.id === t.id) return out;
  const allied = p.ally === t.id && t.ally === p.id;
  const busy = p.enemy != null || t.enemy != null;
  const united = p.federation != null && p.federation === t.federation;
  if (allied) out.push(["Betray", "Break the pact with " + t.name + ".", t.id]);
  else if (!busy && p.ally == null && t.ally == null)
    out.push(["Alliance", "Create a mutual pact with " + t.name + ".", t.id]);
  if (!busy && !united && p.independent && t.independent)
    out.push(["Federate", "Form a federation with " + t.name + ".", t.id]);
  if (!busy && !allied && !united)
    out.push(["War", "Attack " + t.name + ". Residents may die.", t.id]);
  if (!p.blocked && !t.blocked && p.enemy !== t.id && p.partner !== t.id)
    out.push([
      "Trade",
      "Arrange a supply exchange with " +
        t.name +
        ". Existing trade partners may be replaced.",
      t.id,
    ]);
  return out;
}
// A bounded diagram keeps the focused colony and all of its direct ties visible.
export function layout(posts, focus, layer) {
  const priority = new Set([
    focus?.id,
    focus?.ally,
    focus?.partner,
    focus?.enemy,
  ]);
  const points = new Map(),
    totals = [];
  const rank = (p) =>
    priority.has(p.id)
      ? -3
      : focus?.federation != null && p.federation === focus.federation
        ? -2
        : layer === "Commerce"
          ? -Number(p.blocked || p.piracy > 0)
          : layer === "Conflict"
            ? -Number(p.enemy != null || p.rebellion > 0)
            : p.independent
              ? -1
              : p.loyalty;
  const centers = [
    [200, 147],
    [602, 147],
    [275, 450],
    [677, 450],
  ];
  for (let d = 0; d < 4; d++) {
    const all = posts.filter((p) => p.dest === d);
    totals.push(all.length);
    const list = all
      .sort((a, b) => rank(a) - rank(b) || a.id - b.id)
      .slice(0, 88);
    const [cx, cy] = centers[d];
    list.forEach((p, i) => {
      const start = i < 22 ? 0 : i < 52 ? 22 : 52,
        cap = start === 0 ? 22 : start === 22 ? 30 : 36;
      const ring = Math.min(cap, list.length - start);
      const theta =
        (d === 0 || d === 2 ? 0 : Math.PI) +
        2 * Math.PI * ((i - start) / ring + (start === 22 ? 0.018 : 0));
      const r = start === 0 ? 87 : start === 22 ? 105 : 123;
      points.set(p.id, {
        p,
        x: cx + Math.cos(theta) * r,
        y: cy + Math.sin(theta) * r,
        color: color(p, layer),
        radius: list.length > 52 ? 4.9 : list.length > 16 ? 6 : 8,
      });
    });
  }
  return { points, centers, totals };
}
const polar = (i, n, r) => [
  Math.cos((i / n) * 2 * Math.PI) * r,
  Math.sin((i / n) * 2 * Math.PI) * r,
];
function body(d) {
  if (d === 3) {
    return Array.from({ length: 54 }, (_, i) => {
      const [x, y] = polar(i, 54, 30 + ((i * 53) % 32));
      const a = 2 + ((i * 31) % 9);
      return `<path d="M-1 -.6 L-.35 -1 L.9 -.5 L1 .45 L0 .92 L-.8 .69Z" fill="url(#colShade1)" transform="translate(${x} ${y * 0.71 - x * 0.3}) rotate(${i * 73}) scale(${a})" opacity="${0.64 + (i % 4) * 0.1}"/>`;
    }).join("");
  }
  let detail = "";
  if (d === 0) {
    detail = `<path fill="#467f7a" d="M-59 -27 L-31 -47 -16 -29 -23 -17 -8 -4 -23 4 -39 -7 -54 11 Z M-16 10 L1 6 18 21 -2 44 -11 36 -7 21 Z M9 -40 L38 -47 63 -16 51 18 31 1 14 9 19 -16 Z"/>
 <path d="M-58 -6 Q-12 -27 6 -16 T69 -20 M-65 23 Q-23 10 12 26 T62 29 M-29 -33 Q-5 -28 46 -39" stroke="#e2faff" stroke-width="6" opacity=".44" fill="none"/>`;
  } else if (d === 1) {
    detail = Array.from({ length: 34 }, (_, i) => {
      const [x, y] = polar(i * 17, 34, (i * 31) % 55);
      return `<circle cx="${x}" cy="${y}" r="${2 + (i % 9)}" fill="#101e33" stroke="#f0f9ff" stroke-width="1" opacity=".19"/>`;
    }).join("");
  } else {
    detail = `<path d="M-63 -23 Q-30 -8 14 -25 T75 -10 M-66 21 Q-42 11 -26 25 T64 12" fill="none" stroke="#73342b" opacity=".55" stroke-width="14"/>
 <path d="M-49 3 L-5 2 Q6 -9 31 4 T53 1" fill="none" stroke="#53221b" opacity=".64" stroke-width="3"/>
 <path d="M-42 -44 Q-20 -37 32 -47 L0 -65Z" fill="#ffefdf" opacity=".8"/>`;
  }
  return `<circle r="60" fill="url(#colShade${d})"/><g clip-path="url(#colDisc)">${detail}</g><circle r="60" fill="url(#colNight)"/><circle r="60" fill="none" stroke="#f3faff" opacity=".24"/>`;
}
const definitions = `<defs><clipPath id="colDisc"><circle r="60"/></clipPath>
${[
  ["#6dd4eb", "#164783"],
  ["#ddd6c7", "#706f83"],
  ["#ffa26f", "#92342a"],
]
  .map(
    ([a, b], i) =>
      `<radialGradient id="colShade${i}" cx=".27" cy=".25" r=".8"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`,
  )
  .join("")}
<radialGradient id="colNight" cx=".26" cy=".23" r=".82"><stop stop-color="#fff" stop-opacity=".15"/><stop offset=".58" stop-color="#050a1a" stop-opacity=".06"/><stop offset=".92" stop-color="#020615" stop-opacity=".87"/><stop offset="1" stop-color="#0b1731" stop-opacity=".6"/></radialGradient>
<pattern id="colStars" width="320" height="185" patternUnits="userSpaceOnUse">${Array.from({ length: 49 }, (_, i) => `<circle cx="${(i * i * 719) % 320}" cy="${(i * 443) % 185}" r="${0.4 + (i % 11) * 0.09}" fill="#e1eaff" opacity="${0.18 + (i % 6) * 0.08}"/>`).join("")}</pattern>
</defs>`;
function diagram(posts, p, layer) {
  const { points, centers, totals } = layout(posts, p, layer);
  const edges = [],
    nodes = [];
  for (const { p: q, x, y, color: c, radius: r } of points.values()) {
    const current = q === p;
    const adjacent = current || [p.ally, p.enemy, p.partner].includes(q.id);
    const ally = q.ally != null && q.ally !== q.enemy;
    const lines =
      layer === "Commerce"
        ? [[q.partner, mint]]
        : layer === "Conflict"
          ? [
              [q.enemy, red],
              [q.ally, ice],
            ]
          : [
              [q.ally, ice],
              [q.enemy, red],
            ];
    if (layer === "Allegiance" && current && p.federation != null) {
      for (const other of points.values())
        if (other.p.federation === p.federation && other.p !== p)
          lines.push([other.p.id, violet]);
    }
    for (const [id, tint] of lines) {
      const to = points.get(id);
      if (!to || (!current && (id === p.id || id < q.id))) continue;
      const mx = (x + to.x) / 2,
        my = (y + to.y) / 2;
      const dx = to.x - x,
        dy = to.y - y;
      const bend = to.p.dest === q.dest ? 0.52 : 0.12;
      edges.push(
        `<path d="M ${x} ${y} Q ${mx + dy * bend} ${my - dx * bend} ${to.x} ${to.y}" stroke="${tint}" stroke-width="${current ? 2.6 : 1.35}" opacity="${current ? 1 : 0.38}" class="${current ? "col-motion" : ""}" fill="none"/>`,
      );
    }
    const hint = `${q.name} · ${q.independent ? "Independent" : "Loyalty " + pct(q.loyalty)}${ally ? " · Allied" : ""}`;
    nodes.push(`<g role="button" data-post="${q.id}" tabindex="0" aria-label="${hint}" aria-pressed="${current}"><title>${hint}</title>
    <circle cx="${x}" cy="${y}" r="${r + 4}" fill="#03091d" stroke="${current ? "#fff" : adjacent ? c : "transparent"}" stroke-width="${current ? 2.5 : 1}"/>
    <circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>
    ${current ? `<path d="M${x - 3} ${y}h6 M${x} ${y - 3}v6" stroke="#081624" stroke-width="2.4"/>` : ""}</g>`);
  }
  return `<svg viewBox="0 0 880 625" aria-label="Off-world settlements and relationships">
 ${definitions}<rect width="880" height="625" fill="url(#colStars)"/>
 ${centers
   .map(
     ([x, y], d) => `<g transform="translate(${x},${y})">
 <circle r="87" stroke="#6c99c3" opacity=".51" fill="none"/>
 <circle r="105" stroke="#6c99c3" opacity=".22" fill="none" stroke-dasharray="3 5"/>
 <circle r="123" stroke="#6c99c3" opacity=".28" fill="none"/>
 ${body(d)}
 <text x="${d % 2 ? 144 : -144}" y="-19" text-anchor="${d % 2 ? "start" : "end"}" class="col-id">0${d + 1}</text>
 <text text-anchor="middle" y="152" class="col-sector">${sectors[d]} · ${totals[d]}</text>
 </g>`,
   )
   .join("")}
 ${edges.join("")}${nodes.join("")}
 </svg>
 <div class="col-legend">${layers[layer].map(([c, m]) => `<span><i style="background:${c}"></i>${m}</span>`).join("")}</div>
 <div class="col-caption">${points.size < posts.length ? `${points.size} of ${posts.length} shown · Select any site from the list` : "Select a marker to inspect a settlement"} · Schematic distances</div>`;
}
export function colonial({
  $,
  panel,
  action,
  grid,
  row,
  read,
  fmt,
  notify,
  submit,
}) {
  let layer = "Allegiance",
    id = null,
    other = null,
    shell,
    busy = false,
    active = [],
    powers = false;
  const pair = (...a) => '<div class="grid">' + a.join("") + "</div>";
  const readonly = () => read().history || read().state.dipSample;
  const find = (k) => active.find((x) => x.id === k);
  const opts = (omit, f) =>
    sectors
      .map((name, d) => {
        const sites = active.filter((q) => q.dest === d && q.id !== omit);
        return sites.length
          ? `<optgroup label="${name}">${sites.map((q) => `<option value="${q.id}" ${q.id === f ? "selected" : ""}>${q.name}</option>`).join("")}</optgroup>`
          : "";
      })
      .join("");
  function close() {
    shell?.remove();
    shell = null;
    document.body.classList.remove("colonial");
  }
  function open(post) {
    const { state } = read();
    const list = colonies(state);
    if (!list.length) {
      close();
      panel(
        "Diplomacy / Colonies",
        `<h2>Beyond Earth</h2>
      <p>${read().history ? "This snapshot has no colonial governments on record." : "Once a colony is founded, its decisions, loyalty and ties to other settlements will appear here."}</p>
      ${state.dipSample ? "" : action("Explore a sample world", "dip-sample")}
      ${pair(action("Earth diplomacy", "dip-home"), action("Orbit", "space"))}`,
        "colonial",
      );
      return;
    }
    id =
      post ??
      list.find((q) => q.enemy != null || q.rebellion)?.id ??
      list.find((q) => q.federation != null)?.id ??
      list[0].id;
    other = null;
    powers = false;
    if (!shell) {
      shell = document.createElement("section");
      shell.id = "col-map";
      shell.setAttribute("aria-label", "Colony politics");
      document.body.append(shell);
      document.body.classList.add("colonial");
      shell.onclick = (e) => {
        const marker = e.target.closest("[data-post]");
        if (marker) choose(+marker.dataset.post);
        const tab = e.target.closest("[data-action]");
        if (tab) handle(tab.dataset.action);
      };
      shell.onkeydown = (e) => {
        if (
          (e.key === "Enter" || e.key === " ") &&
          e.target.hasAttribute("data-post")
        ) {
          e.preventDefault();
          choose(+e.target.dataset.post);
          shell.querySelector('[data-post="' + id + '"]')?.focus();
        }
      };
    }
    refresh();
    $("drawer").scrollTop = 0;
  }
  function choose(k) {
    if (busy) return;
    id = k;
    other = null;
    refresh();
    $("drawer").scrollTop = 0;
  }
  function controls(p) {
    if (readonly())
      return "<p>Read-only snapshot. Interventions are available in the live world.</p>";
    const t = find(other);
    const actions = options(p, t);
    const commands = (bilateral) =>
      actions
        .filter((a) => (a[2] != null) === bilateral)
        .map(([cmd]) => action(cmd, "col-command-" + cmd))
        .join("");
    return `<details id="col-intervene" ${powers ? "open" : ""}><summary>Divine powers</summary>
     <p>Review effects before confirming each order.</p>
     <div class="grid">${commands(false)}</div>
     ${
       t
         ? `<h3>Foreign relations</h3><select id="col-target" aria-label="Target colony">${opts(p.id, other)}</select>
     <div class="grid">${commands(true)}</div>
     <p>Federation requires two independent settlements. Active wars, blockades and existing pacts limit new treaties.</p>`
         : ""
     }
   </details>`;
  }
  function refresh() {
    if (!shell) {
      if (read().mode === "colonial" && colonies(read().state).length) open();
      return;
    }
    const { state: s } = read();
    active = colonies(s);
    if (!active.length) return open();
    const p = find(id) ?? active[0];
    id = p.id;
    if (!find(other) || other === p.id)
      other = p.enemy ?? p.ally ?? p.partner ?? active.find((q) => q !== p)?.id;
    const marked = p.independent
      ? "Independent since " + p.independent
      : p.rebellion
        ? "In revolt"
        : "Dependent";
    const status = p.blocked
      ? "Blockaded until " + p.blockade
      : p.independent
        ? "Self-governing"
        : p.isolated
          ? "Supply line cut"
          : "Connected to " + p.city;
    shell.innerHTML = `<div class="col-sheet"><div class="col-mast">
    <div><small>${s.dipSample ? "Sample" : read().history ? "Archive" : "Live"} · Year ${fmt(s.year)}</small><strong>Colony politics</strong></div>
    <div>${Object.keys(layers)
      .map(
        (l) =>
          `<button class="${layer === l ? "active" : ""}" data-action="col-mode-${l}" aria-pressed="${layer === l}">${l}</button>`,
      )
      .join("")}</div></div>
    <div class="col-tally"><span>${fmt(active.length)} settlements</span><span>${fmt(active.filter((q) => q.independent).length)} independent</span><span>${new Set(active.map((q) => q.federation).filter((x) => x != null)).size} federations</span><span>${active.filter((q) => q.enemy != null).length} at war</span></div>
    ${diagram(active, p, layer)}</div>`;
    const relation = (k, label) => {
      const q = find(k);
      return q ? row(label, q.name + " ↗", "col-post-" + k) : "";
    };
    const members =
      p.federation != null
        ? active.filter((q) => q.federation === p.federation && q !== p)
        : [];
    const alarm = [
      p.rebellion
        ? `The revolt will be decided in year ${p.rebellion}. Defense and allies improve its chances.`
        : "",
      p.enemy != null
        ? `Fighting ${find(p.enemy)?.name ?? "a rival"}. ${fmt(p.losses)} combat deaths since founding.`
        : "",
      p.blocked
        ? `A blockade disrupts shipments until year ${p.blockade}.`
        : "",
      p.piracy > 0 ? `Pirates took ${unit(p.piracy)} cargo this year.` : "",
    ].filter(Boolean);
    const flow = (v) =>
      v === 0 ? "No net change" : (v > 0 ? "+" : "") + unit(v);
    const noTies = p.enemy == null && p.ally == null && !members.length;
    panel(
      "Colonies / " + sectors[p.dest],
      `<h2>${p.city}</h2>
    <select id="col-site" aria-label="Colony">${opts(null, id)}</select>
    <small class="col-status">${marked} · ${p.government}</small>
    <p>${p.culture} · Founded in ${p.year}</p>
    ${p.independent ? "" : `<div class="col-loyalty">Loyalty to ${p.city}<b>${pct(p.loyalty)}</b></div><div class="gauge"><i style="background:${color(p, "Allegiance")};width:${pct(p.loyalty)}"></i></div>`}
    ${alarm.length ? `<div class="plot">${alarm.join("<br>")}</div>` : ""}
    ${grid([
      ["Residents", fmt(p.n)],
      ["Defense", pct(p.defense)],
      ["Tax rate", pct(p.tax)],
      ["Parts in tribute", unit(p.tribute)],
    ])}
    ${controls(p)}
    <h3>Allies and rivals</h3>
    ${relation(p.enemy, "At war") || ""}${relation(p.ally, "Mutual pact")}
    ${p.federation != null ? `<details><summary>Federation ${p.federation} · ${members.length + 1} members</summary><p>Member settlements share defense and favor trade with each other.</p>${members.map((q) => relation(q.id, "Member")).join("")}</details>` : ""}
    ${noTies ? "<p>No active pacts or wars.</p>" : ""}
    <h3>Supply routes</h3>
    <p>${status}. ${p.independent ? "Home deliveries and taxation have ended." : ""}</p>
    ${relation(p.partner, "Trade partner") || "<p>No colony exchange this year.</p>"}
    ${grid([
      ["Food stores", unit(p.rations)],
      ["Parts stored", unit(p.stock)],
      ["Net food trade", flow(p.food)],
      ["Net parts trade", flow(p.parts)],
    ])}
    <p>Net imports are positive. ${unit(p.output)} food produced for ${unit(p.demand)} required this year. ${fmt(p.losses)} total combat deaths.</p>
    ${pair(action("Earth diplomacy", "dip-home"), action("Orbit", "space"))}
    ${read().history ? action("Back to live", "return") : ""}`,
      "colonial",
    );
    $("col-site").onchange = (e) => choose(+e.target.value);
    if ($("col-target"))
      $("col-target").onchange = (e) => {
        other = +e.target.value;
        powers = true;
        refresh();
      };
    if ($("col-intervene"))
      $("col-intervene").ontoggle = (e) => {
        if (e.target.isConnected) powers = e.target.open;
      };
    if (busy) lock(true);
  }
  function lock(value) {
    for (const e of document.querySelectorAll(
      "#col-intervene button,#col-intervene select,#col-site",
    ))
      e.disabled = value;
  }
  async function handle(a) {
    if (!a.startsWith("col-") || !shell || busy) return;
    if (a.startsWith("col-post-")) return choose(+a.slice(9));
    if (a.startsWith("col-mode-")) {
      layer = a.slice(9);
      refresh();
      return;
    }
    if (!a.startsWith("col-command-") || readonly()) return;
    const cmd = a.slice(12),
      p = find(id);
    const order = options(p, find(other)).find((a) => a[0] === cmd);
    if (
      !order ||
      !confirm(
        p.name +
          " · " +
          cmd +
          "\n\n" +
          order[1] +
          "\n\nRecord this intervention?",
      )
    )
      return;
    busy = true;
    lock(true);
    try {
      await submit(cmd, p.id, order[2]);
    } catch (e) {
      notify(e.message);
    } finally {
      busy = false;
      lock(false);
    }
  }
  return { handle, open, refresh, close };
}
