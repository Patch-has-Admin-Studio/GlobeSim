import { countryName, capitalIndex } from "./country.js";
import { corridors } from "./corridors.js";
import { forces } from "./forces.js";
import { homeFront } from "./front.js";
import { lands } from "./marches.js";
const titles = {
  nation: "State",
  corridors: "Economy",
  forces: "Military",
  frontiers: "Explore",
  heritage: "Heritage",
  press: "Gazette",
  lands: "Territory",
};
const percent = (n) => Math.round(n * 100) + "%";
const money = (n) => n.toFixed(2);
const order = (cmd, label = cmd, to = "") =>
  `<button data-act="${cmd}" ${to !== "" ? 'data-to="' + to + '"' : ""}>${label}</button>`;
const pair = (...body) => `<div class="grid">${body.join("")}</div>`;
const bar = (v, label) =>
  `<div class="meter">${label}<progress value="${v}" max="1"></progress> ${percent(v)}</div>`;
const chooser = (id, options) =>
  `<select id="${id}" aria-label="${id.replaceAll("-", " ")}">${options.join("")}</select>`;
export function flag(n) {
  const [a, b, c] = n.colors;
  return `<svg viewBox="0 0 72 48" width="57" height="38" aria-label="Flag of ${n.name}" role="img"><rect width="72" height="48" fill="${a}"/><path d="M0 16H72V32H0Z" fill="${b}"/><path d="M0 0H31V32H72V48H0Z" fill="${c}"/><g fill="${b}">${n.symbol % 2 ? '<path d="M16 4L27 16 16 28 5 16Z"/>' : '<circle cx="16" cy="16" r="10"/>'}</g><g fill="${a}">${Array.from({ length: 1 + Math.floor(n.symbol / 2) }, (_, i) => `<circle cx="${16 + (i - Math.floor(n.symbol / 2) * 0.5) * 6}" cy="16" r="2.2"/>`).join("")}</g></svg>`;
}
const culture = [
  "Diving endurance",
  "Swim speed",
  "Salt tolerance",
  "Drought tolerance",
  "Stamina",
  "Foraging",
  "Thin air",
  "Cold resistance",
  "Climbing",
];
export function mapKey(tab) {
  if (tab === "frontiers")
    return '<div class="route-key"><span style="color:#83f3df">┄ Expedition</span><span style="color:#fff6bd">● Landfall</span></div>';
  if (tab !== "nation" && tab !== "corridors") return "";
  return `<div class="route-key">
    <span style="color:#f4c160">━ Road</span>
    <span style="color:#f3eaca">┅ Rail</span>
    <span style="color:#77dafa">┄ Sea</span>
    <span style="color:#97f3a0">┄ Grid</span>
    <span style="color:#fc7766">━ Damage</span>
    <span style="color:#f77972">● Claim</span>
    ${tab === "corridors" ? '<span style="color:#ffc96e">• Crossing</span><span style="color:#ff7862">• Closed</span>' : ""}
  </div>`;
}
function provinceList(s, n, i, action) {
  return s.cities
    .map((x, k) => ({ ...x, k }))
    .filter((c) => c.n > 0 && c.nation === n.id)
    .sort(
      (a, b) =>
        Number(b.k === n.capital) - Number(a.k === n.capital) || b.n - a.n,
    )
    .map(
      (c) =>
        `<button class="row" data-action="realm-nation-${c.k}"><small>${c.k === n.capital ? "★ Capital" : percent(s.realms.provinces[c.k].loyalty) + " loyalty"} · ${c.n.toLocaleString("en-US")}</small>${c.name} ${i === c.k ? " •" : "↗"}</button>`,
    )
    .join("");
}
function government(s, n, i, grid, action) {
  const p = s.realms.provinces[i],
    c = s.cities[i],
    town = (k) => s.cities[k]?.name;
  const bonds = s.realms.bonds.filter((t) => t.a === n.id || t.b === n.id);
  const foreign = s.realms.countries.filter((t) => t.id !== n.id);
  const related = new Set(
    s.diplomacy.neighbors
      .filter((e) => e.a === n.id || e.b === n.id)
      .map((e) => (e.a === n.id ? e.b : e.a)),
  );
  foreign.sort(
    (a, b) =>
      Number(related.has(b.id)) - Number(related.has(a.id)) ||
      a.name.localeCompare(b.name),
  );
  return `<p class="motto">“${n.motto}”</p>
 <div class="council-seat"><small>${n.charter} charter · ${n.party}</small><strong>${n.leader}</strong>
 <p>★ ${town(n.capital)} · ${n.charter === "Republic" || n.charter === "Federation" ? "Election" : "Review"} in ${n.term}</p>
 ${bar(n.legitimacy, "Legitimacy")}</div>
 ${n.claimant != null ? `<article class="claim">${town(n.claimant)} contests the succession. Settle before ${n.crisis}.${order("Settle crisis", "Negotiate · 1")}</article>` : ""}
 <h3>National accounts</h3>
 ${grid([
   ["Treasury", money(n.funds)],
   ["Tax rate", n.rate + "%"],
   ["Revenue", money(n.income)],
   ["Spending", money(n.outlay)],
 ])}
 <p>Priority · ${n.law}</p>
 <details><summary>Budget & constitution</summary>
 <p>Provincial levies fund this budget. Autonomous towns pay half.</p>
 ${pair(order("Cut tax", "−4 points"), order("Raise tax", "+4 points"))}
 <p>Spend on food relief, infrastructure, knowledge sharing or fortifications.</p>
 ${pair(...["Relief", "Public works", "Schools", "Defense"].map((x) => order(x)))}
 <h3>Constitution</h3>${pair(...["Customary", "Crown", "Republic", "Federation"].map((x) => order(x)))}
 <p>Republics and federations elect a leader every eight years. The winning bloc sets the budget.</p>
 ${["Civic league", "Merchant guild", "Temple council", "Frontier guard"]
   .map((v, k) =>
     bar(
       n.votes[k] /
         Math.max(
           1,
           n.votes.reduce((a, b) => a + b, 0),
         ),
       v,
     ),
   )
   .join("")}</details>
 <h3>${c.name} · ${i === n.capital ? "Capital" : p.autonomy ? "Autonomous" : "Province"}</h3>
 <p>Governor · ${p.governor}</p>${bar(p.loyalty, "Loyalty")}
 ${p.movement ? bar(p.movement / 10, "Secession") : ""}
 <p>Paid ${money(p.paid)} · Received ${money(p.grant)}</p>
 ${i === n.capital ? "" : order("Local rule", p.autonomy ? "Restore central rule" : "Grant autonomy")}
 <details><summary>Provinces & capital</summary>${provinceList(s, n, i, action)}</details>
 <details><summary>Marriages, claims & union</summary>
 ${bonds
   .map(
     (
       b,
     ) => `<p><b>${countryName(s, b.a === n.id ? b.b : b.a)}</b> · Contact since ${b.met}
 ${b.wedding > s.year ? `<br>${b.families} united until ${b.wedding}` : ""}
 ${b.dispute > s.year ? `<br>Disputed frontier · ${town(b.site)} until ${b.dispute}` : ""}</p>`,
   )
   .join("")}
 ${
   foreign.length
     ? chooser(
         "foreign-house",
         foreign.map(
           (x) =>
             `<option value="${x.capital}">${x.name}${related.has(x.id) ? " · Neighbor" : ""}</option>`,
         ),
       ) +
       pair(
         ...["Royal marriage", "Press claim", "Renounce claim", "Unite"].map(
           (v) => order(v, v, "foreign-house"),
         ),
       )
     : ""
 }
 <p>A marriage improves relations for 60 years. Union brings a peaceful ally with at least 45 trust into a federation led by ${n.name}.</p></details>`;
}
function explorers(s, n, i, grid, action) {
  const l = s.frontiers.sites[i],
    town = s.cities[i];
  const fleet = s.frontiers.voyages,
    trips = fleet.filter((v) => v.owner === n.id);
  const family = s.cities[l.family]?.name;
  return `<h3>Overseas expeditions</h3>${grid([
    ["At sea worldwide", s.frontiers.atSea.toLocaleString("en-US")],
    ["Home expeditions", trips.length],
    ["Trade contacts", l.contacts],
    ["Origin", l.sea ? "Landfall" : l.parent != null ? "Overland" : "Founder"],
  ])}
 ${trips.map((v) => `<section><b>Captain ${v.captain}</b><p>${v.settlers} people from ${s.cities[v.home].name} · Landfall in ${v.due}</p>${bar((s.year - v.depart) / (v.due - v.depart), "Voyage")}</section>`).join("")}
 <p>Send settlers from a coastal town with sailing, 2,000 people and one unit of wealth.</p>${order("Sail", "Launch expedition")}
 <h3>Language & adaptation</h3>
 <p>${family} family · ${l.dialect === l.family ? "Original dialect" : "Branch " + l.dialect} · Since ${l.split}</p>${bar(l.distance, "Divergence")}
 <details><summary>Inherited traits</summary>${l.traits.map((v, k) => bar(v, culture[k])).join("")}</details>
 <h3>Domestication</h3>${bar(l.gardens, l.crop)}${bar(l.herds, l.animal)}
 ${pair(order("Orchards", "Grow crops · 1"), order("Husbandry", "Raise stock · 1"))}
 <h3>Frontier science</h3>
 <p>Advanced projects begin after synthetic ecosystems. Changing fields resets work on the current project.</p>
 ${s.frontiers.paths
   .map(
     (
       list,
       k,
     ) => `<section><small>${["Ecology · Food and climate", "Fabrication · Production", "Signals · Intelligence"][k]}</small>
 <b>${list[Math.min(3, l.projects[k])]}</b>${bar(l.projects[k] === 4 ? 1 : k === l.path ? l.progress : 0, l.projects[k] + "/4")}
 <p>${list.join(" → ")}</p>${k !== l.path && l.projects[k] < 4 ? order(["Ecology", "Fabrication", "Signals"][k], "Choose field") : ""}</section>`,
   )
   .join("")}`;
}
function heritage(s, n, i, action) {
  const items = s.realms.artifacts.filter(
      (a) => a.keeper === i || a.origin === i,
    ),
    family = s.frontiers.sites[i].family;
  const lineage = s.frontiers.sites
    .map((l, j) => ({ ...l, j }))
    .filter((l) => l.family === family);
  const ruins = s.cities.filter((c) => !c.n);
  return `<h3>House of ${n.house}</h3><p>${n.leader} · ${n.party}<br>${n.name} · Government established in ${n.since}</p>
 ${pair(action("Ruling family", "doc-court"), action("Nation film", "doc-nation"))}
 <h3>Collection & provenance</h3>${items.map((r) => `<section><b>${r.title} of ${s.cities[r.origin].name}</b><p>Held in ${s.cities[r.keeper].name} since ${r.year}${r.unearthed ? " · Excavated" : ""}</p></section>`).join("")}
 ${pair(order("Repatriate", "Return artifact"), order("Excavate", "Excavate nearby"))}
 <details open><summary>${s.cities[family]?.name} settlement family · ${lineage.length}</summary>${lineage
   .map((l) => {
     const c = s.cities[l.j];
     return `<button class="row" data-action="go${c.tile}"><small>${l.sea ? "Overseas" : l.parent == null ? "Original seat" : "From " + s.cities[l.parent].name} · ${c.founded}</small>${c.name}${c.n ? "" : " · Ruins"}</button>`;
   })
   .join("")}</details>
 <details><summary>Archaeological sites · ${ruins.length}</summary>${ruins.map((c) => action(c.name + " ↗", "go" + c.tile)).join("") || "<p>No abandoned settlements have been recorded.</p>"}</details>`;
}
export function council({
  read,
  panel,
  notify,
  action,
  grid,
  get,
  aim,
  focus,
  $,
  apply,
}) {
  let tab = "nation",
    i = 0,
    busy = false,
    version = 0,
    paper = null,
    playing = null,
    cursor = 0,
    local = false;
  function close() {
    clearInterval(playing);
    playing = null;
    version++;
    paper = null;
  }
  function start(view = "nation", id) {
    close();
    const { state: s, selected } = read();
    if (!s.realms || !s.realms.countries.length) {
      notify("Return to live or choose a year with national records");
      return;
    }
    i = id ?? s.cities.findIndex((x) => x.n && x.tile === selected);
    if (!s.cities[i]?.n) i = s.realms.countries[0].capital;
    tab = titles[view] ? view : "nation";
    focus(i, tab);
    render(true);
  }
  function press() {
    if (!paper) return "<p>Collecting dispatches…</p>";
    const r = paper.stories[cursor];
    return `<article class="gazette"><span>THE WORLD GAZETTE</span><small>${local ? "National" : "Global"} edition · ${paper.year}</small>
   ${
     r
       ? `<h3>${r.kind} · ${r.year}</h3><p>${r.text}</p>${r.figure ? `<small>Recorded figure · ${r.figure}</small>` : ""}
   ${r.prior ? `<div class="earlier"><small>Earlier here · ${r.prior.year}</small>${r.prior.text}</div>` : ""}`
       : "<p>No reports in this edition.</p>"
   }</article>
   ${pair(action(playing ? "Pause film" : "Play film", "news-play"), action(local ? "World edition" : "Local edition", "news-scope"))}
   ${read().history ? "" : '<a class="book" href="/api/book" download="GlobeSim-history.md">Download world history ↓</a>'}
   ${paper.stories.map((v, k) => `<button class="row" data-action="news-${k}"><small>Year ${v.year} · ${v.kind}</small>${v.text}</button>`).join("")}`;
  }
  function render(reset = false) {
    const { state: s, history } = read(),
      town = s.cities[i];
    if (!s.realms || !town?.n) return notify("Select a living settlement");
    const n = s.realms.countries.find((x) => x.id === town.nation);
    if (!n) return;
    const scroll = reset ? 0 : $("drawer").scrollTop;
    const open = reset
      ? []
      : [...$("content").querySelectorAll("details[open]")].map(
          (x) => x.querySelector("summary")?.textContent,
        );
    const choices = reset
      ? []
      : [...$("content").querySelectorAll("select[id]")].map((x) => [
          x.id,
          x.value,
        ]);
    const html = () =>
      ({
        nation: () => government(s, n, i, grid, action),
        corridors: () => corridors(s, i),
        forces: () => homeFront(s, i) + forces(s, i),
        frontiers: () => explorers(s, n, i, grid, action),
        heritage: () => heritage(s, n, i, action),
        lands: () => lands(s, i),
        press: () => press() + homeFront(s, i),
      })[tab]();
    panel(
      "Council · " + s.year,
      `<div class="council">
    <div class="c-head">${flag(n)}<div><small>${n.form} · ${n.name}</small><h2>${town.name}</h2></div></div>
    <div class="c-tabs">${Object.entries(titles)
      .filter(([k]) => k !== "lands" || s.land)
      .map(
        ([k, label]) =>
          `<button data-action="realm-${k}-${i}" class="${tab === k ? "chosen" : ""}">${label}</button>`,
      )
      .join("")}</div>
    ${mapKey(tab)}
    ${html()}
    <details><summary>Change settlement</summary>${chooser(
      "switch-town",
      s.cities.map((v, k) =>
        v.n
          ? `<option value="${k}" ${k === i ? "selected" : ""}>${v.name} · ${countryName(s, v.nation)}</option>`
          : "",
      ),
    )}</details>
    ${pair(action("Visit town", "go" + town.tile), action("Diplomacy", "dip-home"))}
    </div>`,
      "council",
    );
    for (const node of $("content").querySelectorAll("[data-act]"))
      node.disabled = history || busy;
    for (const el of $("content").querySelectorAll("details"))
      if (open.includes(el.querySelector("summary")?.textContent))
        el.open = true;
    for (const [id, val] of choices)
      if ($(id) && [...$(id).options].some((x) => x.value === val))
        $(id).value = val;
    $("switch-town").onchange = (e) => start(tab, +e.target.value);
    $("drawer").scrollTop = scroll;
    if (tab === "press" && !paper) {
      const token = ++version;
      get("gazette?end=" + s.year + (local ? "&nation=" + n.id : ""))
        .then((v) => {
          if (version !== token || read().mode !== "council") return;
          paper = v;
          cursor = 0;
          render(true);
        })
        .catch((e) => notify(e.message));
    }
  }
  async function enact(node) {
    if (busy || read().history || read().state.sample) return;
    const { state: s } = read();
    const field = node.dataset.to,
      to = field ? Number($(field)?.value ?? field) : i;
    if (!Number.isInteger(to)) return notify("Choose an intended recipient");
    if (
      [
        "Sail",
        "Unite",
        "Press claim",
        "Annex",
        "Repatriate",
        "Regime change",
        "Interdict",
      ].includes(node.dataset.act) &&
      !confirm(
        node.textContent +
          " · " +
          s.cities[i].name +
          (i !== to ? " → " + s.cities[to].name : "") +
          "?",
      )
    )
      return;
    busy = true;
    node.disabled = true;
    try {
      const res = await fetch("/api/council", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tab,
          i,
          to,
          cmd: node.dataset.act,
          year: s.year,
          revision: s.revision,
        }),
      });
      if (!res.ok) throw Error(await res.text());
      const next = await res.json();
      await apply(next);
      notify("Order recorded in the chronicle");
    } catch (e) {
      notify(e.message);
    } finally {
      busy = false;
      if (read().mode === "council") render();
    }
  }
  function news(code) {
    if (!paper) return;
    if (code === "scope") {
      local = !local;
      return start("press", i);
    }
    const jump = (k) => {
      cursor = k;
      aim(paper.stories[k].tile);
      render(true);
    };
    if (code === "play") {
      if (!playing && paper.stories.length) {
        jump(0);
        playing = setInterval(() => {
          if (cursor + 1 >= paper.stories.length) {
            clearInterval(playing);
            playing = null;
            render(true);
            return;
          }
          jump(cursor + 1);
        }, 5200);
      } else {
        clearInterval(playing);
        playing = null;
      }
      render(true);
    } else jump(+code);
  }
  return {
    start,
    close,
    news,
    enact,
    refresh() {
      if (tab !== "press" && !busy) render();
    },
    current: () => ({ tab, i }),
  };
}
